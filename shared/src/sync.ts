import { z } from 'zod'
import { p5DateTimeSchema, p5IdSchema, p5RevisionSchema } from './p5.js'
import {
  type ParseResult,
  type UnsupportedPayloadVersionErrorResponse,
  type ValidationErrorResponse,
  toValidationErrorResponse,
} from './errors.js'

/**
 * Payload and client versioning contract (REL-07, Q-NFR-02).
 * Supports current and immediately preceding payload formats (30-day compatibility window).
 */
export const CURRENT_CLIENT_VERSION = '2026.12.1'
export const MIN_SUPPORTED_CLIENT_VERSION = '2026.11.1'
export const CURRENT_PAYLOAD_VERSION = '2026-12-v1'
export const SUPPORTED_PAYLOAD_VERSIONS = [
  '2026-12-v1',
  '2026-11-v1',
] as const

export type SupportedPayloadVersion = (typeof SUPPORTED_PAYLOAD_VERSIONS)[number]

export function isSupportedPayloadVersion(
  version: string,
): version is SupportedPayloadVersion {
  return (SUPPORTED_PAYLOAD_VERSIONS as readonly string[]).includes(version)
}

export const syncEntityTypeSchema = z.enum([
  'property',
  'parcel',
  'harvest_campaign',
  'campaign_coverage',
  'worker',
  'work_plan',
  'planned_assignment',
  'planned_work_period',
  'planned_break',
  'daily_attendance',
  'actual_work_assignment',
  'work_period',
  'work_break',
  'delivery',
  'transport_record',
  'olive_batch',
  'weighing_ticket',
  'ticket_adjustment',
  'yield_analysis',
  'ticket_valuation',
  'document',
  'document_version',
  'worker_signature',
  'source_attachment',
])
export type SyncEntityType = z.infer<typeof syncEntityTypeSchema>

export const syncOperationKindSchema = z.enum(['create', 'update', 'delete'])
export type SyncOperationKind = z.infer<typeof syncOperationKindSchema>

export const syncOutcomeStatusSchema = z.enum([
  'accepted',
  'rejected',
  'conflict',
])
export type SyncOutcomeStatus = z.infer<typeof syncOutcomeStatusSchema>

export const syncChangeKindSchema = z.enum(['upsert', 'delete'])
export type SyncChangeKind = z.infer<typeof syncChangeKindSchema>

export const syncPushOperationSchema = z
  .object({
    operationId: p5IdSchema,
    entityType: syncEntityTypeSchema,
    entityId: p5IdSchema,
    operationKind: syncOperationKindSchema,
    baseRevision: p5RevisionSchema.nullable(),
    dependsOn: z.array(p5IdSchema).default([]),
    recordedAt: p5DateTimeSchema,
    payload: z.record(z.string(), z.unknown()).nullable(),
  })
  .superRefine((op, ctx) => {
    if (op.operationKind === 'delete' && op.payload !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['payload'],
        message: 'Delete operations must set payload to null.',
      })
    }
    if (op.operationKind !== 'delete' && op.payload === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['payload'],
        message: `${op.operationKind} operations require a non-null payload object.`,
      })
    }
  })

export const syncPushRequestSchema = z.object({
  clientVersion: z.string().trim().min(1),
  payloadVersion: z.string().trim().min(1),
  deviceId: z.string().trim().min(1).max(128),
  operations: z.array(syncPushOperationSchema).min(1).max(200),
})

export const syncPushOperationOutcomeSchema = z.object({
  operationId: p5IdSchema,
  entityType: syncEntityTypeSchema,
  entityId: p5IdSchema,
  outcomeStatus: syncOutcomeStatusSchema,
  resultRevision: p5RevisionSchema.nullable(),
  errorCode: z.string().trim().min(1).nullable(),
  errorMessage: z.string().trim().min(1).nullable(),
  acceptedSnapshot: z.record(z.string(), z.unknown()).nullable(),
})

export const syncPushResponseSchema = z.object({
  serverTime: p5DateTimeSchema,
  payloadVersion: z.string().trim().min(1),
  outcomes: z.array(syncPushOperationOutcomeSchema),
})

export const syncPullQuerySchema = z.object({
  sinceCursor: z.string().regex(/^\d+$/).default('0'),
  clientVersion: z.string().trim().min(1),
  payloadVersion: z.string().trim().min(1),
  deviceId: z.string().trim().min(1).max(128),
  limit: z.coerce.number().int().min(1).max(500).default(200),
})

export const syncChangeFeedEntrySchema = z.object({
  cursorSeq: z.string().regex(/^\d+$/),
  entityType: syncEntityTypeSchema,
  entityId: p5IdSchema,
  changeKind: syncChangeKindSchema,
  entityRevision: p5RevisionSchema,
  propertyId: p5IdSchema.nullable(),
  occurredAt: p5DateTimeSchema,
  snapshot: z.record(z.string(), z.unknown()).nullable(),
})

export const syncPullResponseSchema = z.object({
  serverTime: p5DateTimeSchema,
  payloadVersion: z.string().trim().min(1),
  nextCursor: z.string().regex(/^\d+$/),
  requiresFullRefresh: z.boolean(),
  changes: z.array(syncChangeFeedEntrySchema),
})

export type SyncPushOperation = z.infer<typeof syncPushOperationSchema>
export type SyncPushRequest = z.infer<typeof syncPushRequestSchema>
export type SyncPushOperationOutcome = z.infer<typeof syncPushOperationOutcomeSchema>
export type SyncPushResponse = z.infer<typeof syncPushResponseSchema>
export type SyncPullQuery = z.infer<typeof syncPullQuerySchema>
export type SyncChangeFeedEntry = z.infer<typeof syncChangeFeedEntrySchema>
export type SyncPullResponse = z.infer<typeof syncPullResponseSchema>

export type SyncPushValidationResult =
  | ParseResult<SyncPushRequest>
  | {
      ok: false
      error: UnsupportedPayloadVersionErrorResponse | ValidationErrorResponse
    }

const syncPayloadVersionHeaderSchema = z.object({
  payloadVersion: z.string().trim().min(1),
})

function checkUnsupportedPayloadVersion(
  rawInput: unknown,
  contextLabel: string,
): UnsupportedPayloadVersionErrorResponse | null {
  const header = syncPayloadVersionHeaderSchema.safeParse(rawInput)
  if (!header.success) {
    return null
  }
  if (!isSupportedPayloadVersion(header.data.payloadVersion)) {
    return {
      code: 'UNSUPPORTED_PAYLOAD_VERSION',
      message: `Payload version '${header.data.payloadVersion}' is no longer supported for ${contextLabel}. Pending local proposals are preserved for refresh/recovery.`,
      receivedPayloadVersion: header.data.payloadVersion,
      supportedPayloadVersions: SUPPORTED_PAYLOAD_VERSIONS,
      minSupportedClientVersion: MIN_SUPPORTED_CLIENT_VERSION,
      recoveryAction: 'refresh_and_recover',
    }
  }
  return null
}

/**
 * Validates envelope payloadVersion compatibility first (REL-07 recoverable rejection
 * even when an older client sends an obsolete payload shape), then validates the
 * full Zod schema shape without touching server state.
 */
export function validateSyncPushRequest(
  rawBody: unknown,
): SyncPushValidationResult {
  const versionError = checkUnsupportedPayloadVersion(rawBody, 'push')
  if (versionError) {
    return { ok: false, error: versionError }
  }

  const parsed = syncPushRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return {
      ok: false,
      error: toValidationErrorResponse(parsed.error, 'Invalid sync push request.'),
    }
  }

  return { ok: true, data: parsed.data }
}

export function validateSyncPullQuery(
  rawQuery: unknown,
):
  | { ok: true; data: SyncPullQuery }
  | {
      ok: false
      error: UnsupportedPayloadVersionErrorResponse | ValidationErrorResponse
    } {
  const versionError = checkUnsupportedPayloadVersion(rawQuery, 'pull')
  if (versionError) {
    return { ok: false, error: versionError }
  }

  const parsed = syncPullQuerySchema.safeParse(rawQuery)
  if (!parsed.success) {
    return {
      ok: false,
      error: toValidationErrorResponse(parsed.error, 'Invalid sync pull query.'),
    }
  }

  return { ok: true, data: parsed.data }
}
