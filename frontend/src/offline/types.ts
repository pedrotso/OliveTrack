import type { EntityKind, EntityMap, EvidenceFile, ID, ISODateTime, SyncState } from '../mocks/types'

export type AnyEntity = EntityMap[EntityKind]

export type SyncedEntity = Exclude<AnyEntity, EvidenceFile>

export function hasSyncMeta(record: AnyEntity): record is SyncedEntity {
  return 'revision' in record
}

export type OutboxState =
  | 'pending'
  | 'synchronising'
  | 'accepted'
  | 'transmission_failed'
  | 'rejected'
  | 'conflicted'
  | 'outcome_uncertain'

export type OperationKind = 'create' | 'update' | 'delete'

export interface OutboxOperation {
  seq?: number
  operationId: ID
  userId: ID
  workspaceId: ID
  entityKind: EntityKind
  entityId: ID
  kind: OperationKind
  baseRevision: number | null
  payload: AnyEntity | null
  dependsOn: ID[]
  recordedAt: ISODateTime
  state: OutboxState
  attempts: number
  lastAttemptAt: ISODateTime | null
  lastError: string | null
}

export interface LocalRow {
  kind: EntityKind
  id: ID
  acceptedRevision: number
  pendingDelete: boolean
  data: AnyEntity
}

export interface Tombstone {
  kind: EntityKind
  id: ID
  revision: number
  deletedAt: ISODateTime
}

export interface MetaEntry {
  key: string
  value: string | number | boolean | null
}

export interface PreparedSubset {
  kind: EntityKind
  preparedAt: ISODateTime
  count: number
}

export type FileReadinessState = 'preparing' | 'ready' | 'failed'

export interface FileReadiness {
  id: ID
  state: FileReadinessState
  sizeBytes: number
  updatedAt: ISODateTime
}

export interface FileContent {
  id: ID
  blob: Blob
}

export interface DeletionMarker {
  kind: EntityKind
  id: ID
  revision: number
}

export interface TransitionOptions {
  serverRevision?: number
  error?: string
  now?: Date
}

export type LocalErrorReason =
  | 'quota'
  | 'workspace_mismatch'
  | 'has_dependants'
  | 'operation_in_flight'
  | 'pending_delete'
  | 'unknown_operation'
  | 'unknown_file'
  | 'invalid_transition'
  | 'storage'

export class LocalStoreError extends Error {
  readonly reason: LocalErrorReason

  constructor(reason: LocalErrorReason, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'LocalStoreError'
    this.reason = reason
  }
}

export const FAILED_STATES: readonly OutboxState[] = ['rejected', 'conflicted']

export const ACTIVE_STATES: readonly OutboxState[] = ['pending', 'synchronising', 'transmission_failed', 'outcome_uncertain']

export type { SyncState }
