import type { EntityKind, EntityMap, EvidenceFile, ID } from '../mocks/types'
import type { LocalDatabase } from './db'
import { isOpen } from './outbox'
import { toStoreError, getMeta, META_LAST_ACTIVE } from './meta'
import { hasSyncMeta, type AnyEntity, type DeletionMarker, type LocalRow } from './types'

const DAY_MS = 24 * 60 * 60 * 1000

export const ACCEPTED_CACHE_INACTIVITY_DAYS = 30
export const DELETION_MARKER_RETENTION_DAYS = 90

async function protectedEntityKeys(database: LocalDatabase): Promise<Set<string>> {
  const open = await database.outbox.filter((operation) => isOpen(operation.state)).toArray()
  const unsentFiles = await database.records
    .where('kind')
    .equals('files')
    .filter((row) => !hasSyncMeta(row.data) && row.data.upload !== 'uploaded')
    .toArray()
  return new Set([
    ...open.map((operation) => keyOf(operation.entityKind, operation.entityId)),
    ...unsentFiles.map((row) => keyOf(row.kind, row.id)),
  ])
}

const keyOf = (kind: EntityKind, id: ID): string => `${kind}:${id}`

async function removeRowWithFiles(database: LocalDatabase, row: LocalRow): Promise<void> {
  await database.records.delete([row.kind, row.id])
  if (row.kind === 'files') {
    await database.fileContent.delete(row.id)
    await database.fileReadiness.delete(row.id)
  }
}

export interface SnapshotResult {
  applied: number
  skippedProtected: number
  skippedDeleted: number
  removed: number
}

export async function applyAcceptedSnapshot<K extends EntityKind>(
  database: LocalDatabase,
  kind: K,
  records: readonly EntityMap[K][],
  now: Date = new Date(),
): Promise<SnapshotResult> {
  try {
    return await database.transaction(
      'rw',
      [database.records, database.outbox, database.tombstones, database.manifest, database.fileContent, database.fileReadiness],
      async () => {
        const protectedKeys = await protectedEntityKeys(database)
        const result: SnapshotResult = { applied: 0, skippedProtected: 0, skippedDeleted: 0, removed: 0 }
        const incoming = new Set<ID>()
        for (const record of records) {
          incoming.add(record.id)
          if (protectedKeys.has(keyOf(kind, record.id))) {
            result.skippedProtected += 1
            continue
          }
          const revision = hasSyncMeta(record as AnyEntity) ? (record as Exclude<AnyEntity, EvidenceFile>).revision : 0
          const tombstone = await database.tombstones.get([kind, record.id])
          if (tombstone && tombstone.revision >= revision) {
            result.skippedDeleted += 1
            continue
          }
          const data = hasSyncMeta(record as AnyEntity)
            ? ({ ...(record as Exclude<AnyEntity, EvidenceFile>), sync: 'accepted' } as AnyEntity)
            : ({ ...(record as EvidenceFile), upload: 'uploaded' } as AnyEntity)
          await database.records.put({ kind, id: record.id, acceptedRevision: revision, pendingDelete: false, data })
          result.applied += 1
        }
        const existing = await database.records.where('kind').equals(kind).toArray()
        for (const row of existing) {
          if (incoming.has(row.id) || protectedKeys.has(keyOf(kind, row.id))) continue
          await removeRowWithFiles(database, row)
          result.removed += 1
        }
        await database.manifest.put({ kind, preparedAt: now.toISOString(), count: incoming.size })
        return result
      },
    )
  } catch (error) {
    throw toStoreError(error)
  }
}

export async function applyDeletionMarkers(database: LocalDatabase, markers: readonly DeletionMarker[], now: Date = new Date()): Promise<number> {
  try {
    return await database.transaction('rw', [database.records, database.outbox, database.tombstones, database.fileContent, database.fileReadiness], async () => {
      const protectedKeys = await protectedEntityKeys(database)
      let removed = 0
      for (const marker of markers) {
        const current = await database.tombstones.get([marker.kind, marker.id])
        if (!current || current.revision < marker.revision) {
          await database.tombstones.put({ kind: marker.kind, id: marker.id, revision: marker.revision, deletedAt: now.toISOString() })
        }
        if (protectedKeys.has(keyOf(marker.kind, marker.id))) continue
        const row = await database.records.get([marker.kind, marker.id])
        if (row) {
          await removeRowWithFiles(database, row)
          removed += 1
        }
      }
      return removed
    })
  } catch (error) {
    throw toStoreError(error)
  }
}

export async function removeInaccessible(database: LocalDatabase, isAllowed: (kind: EntityKind, record: AnyEntity) => boolean): Promise<number> {
  try {
    return await database.transaction('rw', [database.records, database.outbox, database.fileContent, database.fileReadiness], async () => {
      const protectedKeys = await protectedEntityKeys(database)
      const rows = await database.records.toArray()
      let removed = 0
      for (const row of rows) {
        if (protectedKeys.has(keyOf(row.kind, row.id)) || isAllowed(row.kind, row.data)) continue
        await removeRowWithFiles(database, row)
        removed += 1
      }
      return removed
    })
  } catch (error) {
    throw toStoreError(error)
  }
}

export interface CleanupResult {
  expired: boolean
  removedRecords: number
  prunedOperations: number
  prunedMarkers: number
}

export async function cleanupLocalStore(database: LocalDatabase, now: Date = new Date()): Promise<CleanupResult> {
  try {
    const lastActive = await getMeta(database, META_LAST_ACTIVE)
    const lastActiveMs = typeof lastActive === 'string' ? Date.parse(lastActive) : Number.NaN
    const inactive = Number.isFinite(lastActiveMs) && now.getTime() - lastActiveMs > ACCEPTED_CACHE_INACTIVITY_DAYS * DAY_MS
    return await database.transaction(
      'rw',
      [database.records, database.outbox, database.tombstones, database.manifest, database.fileContent, database.fileReadiness],
      async () => {
        let removedRecords = 0
        if (inactive) {
          const protectedKeys = await protectedEntityKeys(database)
          const rows = await database.records.toArray()
          for (const row of rows) {
            if (protectedKeys.has(keyOf(row.kind, row.id))) continue
            await removeRowWithFiles(database, row)
            removedRecords += 1
          }
          await database.manifest.clear()
        }
        const operationCutoff = now.getTime() - ACCEPTED_CACHE_INACTIVITY_DAYS * DAY_MS
        const staleOperations = await database.outbox
          .filter((operation) => operation.state === 'accepted' && Date.parse(operation.lastAttemptAt ?? operation.recordedAt) < operationCutoff)
          .toArray()
        await database.outbox.bulkDelete(staleOperations.flatMap((operation) => (operation.seq === undefined ? [] : [operation.seq])))
        const markerCutoff = new Date(now.getTime() - DELETION_MARKER_RETENTION_DAYS * DAY_MS).toISOString()
        const staleMarkers = await database.tombstones.where('deletedAt').below(markerCutoff).toArray()
        await database.tombstones.bulkDelete(staleMarkers.map((marker): [EntityKind, ID] => [marker.kind, marker.id]))
        return {
          expired: inactive,
          removedRecords,
          prunedOperations: staleOperations.length,
          prunedMarkers: staleMarkers.length,
        }
      },
    )
  } catch (error) {
    throw toStoreError(error)
  }
}
