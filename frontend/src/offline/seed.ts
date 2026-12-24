import type { EntityKind, ID } from '../mocks/types'
import { collectionsFor } from '../mocks/store'
import type { LocalDatabase } from './db'
import { getMeta, setMeta } from './meta'
import { hasSyncMeta, type AnyEntity, type LocalRow, type OutboxOperation, type OutboxState } from './types'

export const META_SYNTHETIC_SEEDED = 'syntheticSeededAt'

const STATE_FOR_SYNC: Record<string, OutboxState> = {
  local: 'pending',
  sending: 'synchronising',
  review: 'conflicted',
}

export interface SeedResult {
  seeded: boolean
  records: number
  operations: number
}

function toRow(kind: EntityKind, data: AnyEntity): LocalRow {
  const accepted = !hasSyncMeta(data) || data.sync === 'accepted'
  const acceptedRevision = !hasSyncMeta(data) ? 0 : accepted ? data.revision : Math.max(0, data.revision - 1)
  return { kind, id: data.id, acceptedRevision, pendingDelete: false, data }
}

function toOperation(row: LocalRow, userId: ID, workspaceId: ID, now: Date): OutboxOperation | null {
  const { data } = row
  if (!hasSyncMeta(data) || data.sync === 'accepted') return null
  const state = STATE_FOR_SYNC[data.sync]
  if (!state) return null
  return {
    operationId: crypto.randomUUID(),
    userId,
    workspaceId,
    entityKind: row.kind,
    entityId: row.id,
    kind: row.acceptedRevision === 0 ? 'create' : 'update',
    baseRevision: row.acceptedRevision === 0 ? null : row.acceptedRevision,
    payload: data,
    dependsOn: [],
    recordedAt: data.updatedAt,
    state,
    attempts: state === 'pending' ? 0 : 1,
    lastAttemptAt: state === 'pending' ? null : now.toISOString(),
    lastError: state === 'conflicted' ? 'Seeded conflict for review' : null,
  }
}

export async function seedSyntheticWorkspace(database: LocalDatabase, userId: ID, workspaceId: ID, now: Date = new Date()): Promise<SeedResult> {
  if ((await getMeta(database, META_SYNTHETIC_SEEDED)) !== undefined) return { seeded: false, records: 0, operations: 0 }
  const collections = await collectionsFor(workspaceId)
  const kinds = Object.keys(collections) as EntityKind[]
  return database.transaction('rw', [database.records, database.outbox, database.manifest, database.meta], async () => {
    let records = 0
    let operations = 0
    for (const kind of kinds) {
      const items = collections[kind] as AnyEntity[]
      for (const item of items) {
        const row = toRow(kind, structuredClone(item))
        await database.records.put(row)
        records += 1
        const operation = toOperation(row, userId, workspaceId, now)
        if (operation) {
          await database.outbox.add(operation)
          operations += 1
        }
      }
      await database.manifest.put({ kind, preparedAt: now.toISOString(), count: items.length })
    }
    await setMeta(database, META_SYNTHETIC_SEEDED, now.toISOString())
    return { seeded: true, records, operations }
  })
}
