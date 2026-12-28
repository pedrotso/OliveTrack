import type { EntityKind, EntityMap, EvidenceFile, ID } from '../mocks/types'
import type { LocalDatabase } from './db'
import { deriveSyncState, isOpen } from './outbox'
import { toStoreError } from './meta'
import { operationsFor, refreshRow } from './operations'
import { referencesOf } from './references'
import {
  ACTIVE_STATES,
  FAILED_STATES,
  hasSyncMeta,
  LocalStoreError,
  type AnyEntity,
  type LocalRow,
  type OutboxOperation,
  type SyncedEntity,
} from './types'

export interface WriteContext {
  database: LocalDatabase
  userId: ID
  workspaceId: ID
  now: () => Date
  createId: () => ID
}

function assertWorkspace(context: WriteContext, record: AnyEntity): void {
  if (record.workspaceId !== context.workspaceId) {
    throw new LocalStoreError('workspace_mismatch', 'Record belongs to another workspace')
  }
}

async function dependencyOperationIds(database: LocalDatabase, ids: readonly ID[], ownId: ID): Promise<ID[]> {
  const found: ID[] = []
  for (const id of ids) {
    if (id === ownId) continue
    const operations = await database.outbox.where('entityId').equals(id).toArray()
    for (const operation of operations) {
      if (isOpen(operation.state)) found.push(operation.operationId)
    }
  }
  return [...new Set(found)]
}

async function replaceFailedOperations(database: LocalDatabase, failed: readonly OutboxOperation[], replacementId: ID | null): Promise<void> {
  if (failed.length === 0) return
  const failedIds = new Set(failed.map((operation) => operation.operationId))
  const dependants = await database.outbox
    .filter((operation) => !failedIds.has(operation.operationId) && operation.dependsOn.some((dependency) => failedIds.has(dependency)))
    .toArray()
  for (const dependant of dependants) {
    const kept = dependant.dependsOn.filter((dependency) => !failedIds.has(dependency))
    const replacement = replacementId && replacementId !== dependant.operationId ? [replacementId] : []
    await database.outbox.put({ ...dependant, dependsOn: [...new Set([...kept, ...replacement])] })
  }
  await database.outbox.bulkDelete(failed.flatMap((operation) => (operation.seq === undefined ? [] : [operation.seq])))
}

async function readPickedContent(record: AnyEntity): Promise<Blob | null> {
  if (hasSyncMeta(record) || !record.url.startsWith('blob:')) return null
  const response = await fetch(record.url)
  return response.blob()
}

async function saveEvidenceFile(context: WriteContext, record: EvidenceFile, content: Blob | null): Promise<EvidenceFile> {
  const stored: EvidenceFile = { ...record, upload: 'pending' }
  if (content) {
    await context.database.fileContent.put({ id: record.id, blob: content })
    await context.database.fileReadiness.put({
      id: record.id,
      state: 'ready',
      sizeBytes: content.size,
      updatedAt: context.now().toISOString(),
    })
  }
  const row: LocalRow = { kind: 'files', id: record.id, acceptedRevision: 0, pendingDelete: false, data: stored }
  await context.database.records.put(row)
  return stored
}

async function saveSyncedRecord(context: WriteContext, kind: EntityKind, record: SyncedEntity): Promise<SyncedEntity> {
  const { database } = context
  const existing = await database.records.get([kind, record.id])
  if (existing?.pendingDelete) {
    throw new LocalStoreError('pending_delete', 'This record is waiting to be deleted and cannot be edited')
  }
  const timestamp = context.now().toISOString()
  const previousOperations = await operationsFor(database, kind, record.id)
  const failed = previousOperations.filter((operation) => FAILED_STATES.includes(operation.state))
  const failedIds = new Set(failed.map((operation) => operation.operationId))
  const remaining = previousOperations.filter((operation) => !failedIds.has(operation.operationId))
  const latest = remaining.filter((operation) => ACTIVE_STATES.includes(operation.state)).at(-1)
  const recreates = existing?.acceptedRevision === 0 && failed.some((operation) => operation.kind === 'create')
  const localRevision = existing && hasSyncMeta(existing.data) ? existing.data.revision : 0
  const draft = { ...record, revision: localRevision + 1, updatedAt: timestamp } as SyncedEntity
  const referenceDependencies = await dependencyOperationIds(database, referencesOf(kind, draft as EntityMap[typeof kind]), record.id)

  let operations: OutboxOperation[]
  if (latest && latest.state === 'pending' && latest.seq !== undefined) {
    const merged: OutboxOperation = {
      ...latest,
      payload: draft,
      recordedAt: timestamp,
      kind: recreates ? 'create' : latest.kind,
      baseRevision: failed.length === 0 || recreates ? latest.baseRevision : existing?.acceptedRevision ?? null,
      dependsOn: [...new Set([...latest.dependsOn, ...referenceDependencies])].filter((dependency) => !failedIds.has(dependency)),
    }
    await database.outbox.put(merged)
    await replaceFailedOperations(database, failed, merged.operationId)
    operations = remaining.map((operation) => (operation.operationId === merged.operationId ? merged : operation))
  } else {
    const created: OutboxOperation = {
      operationId: context.createId(),
      userId: context.userId,
      workspaceId: context.workspaceId,
      entityKind: kind,
      entityId: record.id,
      kind: existing && !recreates ? 'update' : 'create',
      baseRevision: existing && !recreates && !latest ? existing.acceptedRevision : null,
      payload: draft,
      dependsOn: [...new Set([...referenceDependencies, ...(latest ? [latest.operationId] : [])])],
      recordedAt: timestamp,
      state: 'pending',
      attempts: 0,
      lastAttemptAt: null,
      lastError: null,
    }
    await database.outbox.add(created)
    await replaceFailedOperations(database, failed, created.operationId)
    operations = [...remaining, created]
  }

  const stored = { ...draft, sync: deriveSyncState(operations) } as SyncedEntity
  await database.records.put({
    kind,
    id: record.id,
    acceptedRevision: existing?.acceptedRevision ?? 0,
    pendingDelete: false,
    data: stored,
  })
  return stored
}

export async function saveProposal<K extends EntityKind>(context: WriteContext, kind: K, record: EntityMap[K]): Promise<EntityMap[K]> {
  assertWorkspace(context, record)
  try {
    const { database } = context
    const content = await readPickedContent(record)
    const stored = await database.transaction(
      'rw',
      [database.records, database.outbox, database.fileContent, database.fileReadiness],
      async () => {
        if (!hasSyncMeta(record)) return saveEvidenceFile(context, record, content)
        return saveSyncedRecord(context, kind, record)
      },
    )
    return stored as EntityMap[K]
  } catch (error) {
    throw toStoreError(error)
  }
}

export async function removeProposal(context: WriteContext, kind: EntityKind, id: ID): Promise<void> {
  const { database } = context
  try {
    await database.transaction('rw', [database.records, database.outbox, database.fileContent, database.fileReadiness], async () => {
      const row = await database.records.get([kind, id])
      if (!row || row.pendingDelete) return
      const operations = await operationsFor(database, kind, id)

      if (!hasSyncMeta(row.data) || (row.acceptedRevision === 0 && operations.length === 0)) {
        await database.records.delete([kind, id])
        if (kind === 'files') {
          await database.fileContent.delete(id)
          await database.fileReadiness.delete(id)
        }
        return
      }

      const open = operations.filter((operation) => isOpen(operation.state))
      const neverAccepted = row.acceptedRevision === 0 && operations.some((operation) => operation.kind === 'create' && isOpen(operation.state))

      if (neverAccepted) {
        if (open.some((operation) => operation.state !== 'pending' && !FAILED_STATES.includes(operation.state))) {
          throw new LocalStoreError('operation_in_flight', 'This record is being sent and cannot be removed yet')
        }
        const ownIds = new Set(open.map((operation) => operation.operationId))
        const dependants = await database.outbox
          .filter((operation) => operation.entityId !== id && isOpen(operation.state) && operation.dependsOn.some((dependency) => ownIds.has(dependency)))
          .count()
        if (dependants > 0) {
          throw new LocalStoreError('has_dependants', 'Other pending changes depend on this record')
        }
        await database.outbox.bulkDelete(open.flatMap((operation) => (operation.seq === undefined ? [] : [operation.seq])))
        await database.records.delete([kind, id])
        return
      }

      const failed = open.filter((operation) => FAILED_STATES.includes(operation.state))
      const remaining = operations.filter((operation) => !FAILED_STATES.includes(operation.state))
      await replaceFailedOperations(database, failed, null)
      const latest = remaining.filter((operation) => isOpen(operation.state)).at(-1)
      const deletion: OutboxOperation = {
        operationId: context.createId(),
        userId: context.userId,
        workspaceId: context.workspaceId,
        entityKind: kind,
        entityId: id,
        kind: 'delete',
        baseRevision: latest ? null : row.acceptedRevision,
        payload: null,
        dependsOn: latest ? [latest.operationId] : [],
        recordedAt: context.now().toISOString(),
        state: 'pending',
        attempts: 0,
        lastAttemptAt: null,
        lastError: null,
      }
      await database.outbox.add(deletion)
      await database.records.put(refreshRow({ ...row, pendingDelete: true }, [...remaining, deletion]))
    })
  } catch (error) {
    throw toStoreError(error)
  }
}
