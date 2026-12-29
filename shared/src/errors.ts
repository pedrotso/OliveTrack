import type { z } from 'zod'

export type SharedErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNSUPPORTED_PAYLOAD_VERSION'
  | 'UNSUPPORTED_CLIENT_VERSION'
  | 'STALE_REVISION_CONFLICT'
  | 'BUSINESS_RULE_VIOLATION'

export interface ValidationIssue {
  path: string
  code: string
  message: string
}

export interface ValidationErrorResponse {
  code: 'VALIDATION_ERROR'
  message: string
  issues: ValidationIssue[]
}

export interface UnsupportedPayloadVersionErrorResponse {
  code: 'UNSUPPORTED_PAYLOAD_VERSION'
  message: string
  receivedPayloadVersion: string
  supportedPayloadVersions: readonly string[]
  minSupportedClientVersion: string
  recoveryAction: 'upgrade_client' | 'refresh_and_recover'
}

export interface UnsupportedClientVersionErrorResponse {
  code: 'UNSUPPORTED_CLIENT_VERSION'
  message: string
  receivedClientVersion: string
  minSupportedClientVersion: string
  recoveryAction: 'upgrade_client'
}

export interface StaleRevisionConflictErrorResponse {
  code: 'STALE_REVISION_CONFLICT'
  message: string
  entityType: string
  entityId: string
  baseRevision: number
  currentRevision: number
}

export interface BusinessRuleViolationErrorResponse {
  code: 'BUSINESS_RULE_VIOLATION'
  ruleId: string
  message: string
}

export type SharedContractError =
  | ValidationErrorResponse
  | UnsupportedPayloadVersionErrorResponse
  | UnsupportedClientVersionErrorResponse
  | StaleRevisionConflictErrorResponse
  | BusinessRuleViolationErrorResponse

export function formatZodIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.join('.'),
    code: issue.code,
    message: issue.message,
  }))
}

export function toValidationErrorResponse(
  error: z.ZodError,
  message = 'Validation failed',
): ValidationErrorResponse {
  return {
    code: 'VALIDATION_ERROR',
    message,
    issues: formatZodIssues(error),
  }
}

export type ParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ValidationErrorResponse }

/**
 * Validates raw input against a Zod schema, returning a typed discriminated
 * result without mutating or persisting state on invalid payloads.
 */
export function parseWithSchema<T>(
  schema: z.ZodType<T>,
  rawInput: unknown,
  message = 'Validation failed',
): ParseResult<T> {
  const result = schema.safeParse(rawInput)
  if (!result.success) {
    return {
      ok: false,
      error: toValidationErrorResponse(result.error, message),
    }
  }
  return { ok: true, data: result.data }
}
