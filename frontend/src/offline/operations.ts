import type { EntityKind, ID } from '../mocks/types'
import type { LocalDatabase } from './db'
import { assertTransition, deriveSyncState, isOpen } from './outbox'
import {
  hasSyncMeta,
  LocalStoreError,
  type LocalRow,
  type OutboxOperation,
  type OutboxState,
  type TransitionOptions,
} from './types'
import { toStoreError } from './meta'

const FAILURE_STATES: readonly OutboxState[] = ['transmission_failed', 'rejected', 'conflicted', 'outcome_uncertain']

export async function operationsFor(database: LocalDatabase, kind: EntityKind, id: ID): Promise<OutboxOperation[]> {
  return database.outbox.where('[entityKind+entityId]').equals([kind, id]).sortBy('seq')
}

export async function listOperations(database: LocalDatabase, states?: readonly OutboxState[]): Promise<OutboxOperation[]> {
  const all = await database.outbox.orderBy('seq').toArray()
  return states ? all.filter((operation) => states.includes(operation.state)) : all
}

export async function nextSendableOperations(database: LocalDatabase, limit = 50): Promise<OutboxOperation[]> {
  const all = await database.outbox.orderBy('seq').toArray()
  const open = new Set(all.filter((operation) => isOpen(operation.state)).map((operation) => operation.operationId))
  return all
    .filter((operation) => operation.state === 'pending' && operation.dependsOn.every((dependency) => !open.has(dependency)))
    .slice(0, limit)
}

export function refreshRow(row: LocalRow, operations: readonly OutboxOperation[]): LocalRow {
  if (!hasSyncMeta(row.data)) return row
  return { ...row, data: { ...row.data, sync: deriveSyncState(operations) } }
}

export async function transitionOperation(
  database: LocalDatabase,
  operationId: ID,
  to: OutboxState,
  options: TransitionOptions = {},
): Promise<OutboxOperation> {
  const timestamp = (options.now ?? new Date()).toISOString()
  try {
    return await database.transaction('rw', database.records, database.outbox, database.tombstones, async () => {
      const operation = await database.outbox.where('operationId').equals(operationId).first()
      if (!operation || operation.seq === undefined) {
        throw new LocalStoreError('unknown_operation', `Operation ${operationId} does not exist`)
      }
      assertTransition(operationId, operation.state, to)
      const updated: OutboxOperation = {
        ...operation,
        state: to,
        attempts: to === 'synchronising' ? operation.attempts + 1 : operation.attempts,
        lastAttemptAt: to === 'synchronising' ? timestamp : operation.lastAttemptAt,
        lastError: FAILURE_STATES.includes(to) ? (options.error ?? null) : null,
      }
      await database.outbox.put(updated)

      const row = await database.records.get([operation.entityKind, operation.entityId])
      if (!row) return updated

      if (to === 'accepted' && operation.kind === 'delete') {
        await database.records.delete([row.kind, row.id])
        await database.tombstones.put({
          kind: row.kind,
          id: row.id,
          revision: options.serverRevision ?? row.acceptedRevision,
          deletedAt: timestamp,
        })
        return updated
      }

      const operations = await operationsFor(database, row.kind, row.id)
      let next: LocalRow = { ...row }
      if (to === 'accepted' && options.serverRevision !== undefined) {
        next = { ...next, acceptedRevision: options.serverRevision }
        if (hasSyncMeta(next.data) && !operations.some((other) => isOpen(other.state))) {
          next = { ...next, data: { ...next.data, revision: options.serverRevision } }
        }
      }
      if ((to === 'rejected' || to === 'conflicted') && operation.kind === 'delete') {
        next = { ...next, pendingDelete: false }
      }
      await database.records.put(refreshRow(next, operations))
      return updated
    })
  } catch (error) {
    throw toStoreError(error)
  }
}
