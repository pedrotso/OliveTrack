import { z } from 'zod'

export const workspaceRoleSchema = z.enum(['owner', 'manager'])
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>

export const accessStatusSchema = z.enum(['pending', 'active', 'revoked'])
export type AccessStatus = z.infer<typeof accessStatusSchema>

export const invitationStatusSchema = z.enum([
  'pending',
  'accepted',
  'revoked',
  'expired',
])
export type InvitationStatus = z.infer<typeof invitationStatusSchema>

export const OPERATION_CODES = [
  // Default enabled for Field Manager
  'property.consult',
  'parcel.consult',
  'campaign.consult',
  'worker.consult',
  'work_plan.consult',
  'work_plan.create',
  'work_plan.edit',
  'attendance.confirm',
  'actual_work.assignment.record',
  'actual_work.period.record',
  'actual_work.break.record',
  'delivery.departure.record',
  'delivery.record',
  'delivery.arrival.confirm',
  'weighing.record',
  'yield_analysis.record',
  'indicator.operational.consult',

  // Mandatory within manager's assigned responsibility
  'document.insurance.consult',

  // Default disabled — explicit owner grant required
  'worker.create',
  'worker.update',
  'property.manage',
  'parcel.manage',
  'campaign.create',
  'campaign.coverage.manage',
  'campaign.lifecycle.manage',
  'actual_work.correct',
  'delivery.correct',
  'delivery.cancel',
  'delivery.delete',
  'weighing.correct',
  'yield_analysis.correct',
  'record.delete',
  'document.contract.consult',
  'document.other.consult',
  'document.upload',
  'document.generate',
  'document.sign.initiate',
  'indicator.financial.consult',
  'ticket.full.consult',
  'source_attachment.consult',
  'financial.entry',
  'financial.correct',
] as const

export type OperationCode = (typeof OPERATION_CODES)[number]

export const operationCodeSchema = z.enum(OPERATION_CODES)

export const MANDATORY_MANAGER_OPERATIONS: readonly OperationCode[] = [
  'document.insurance.consult',
]

export const DEFAULT_MANAGER_OPERATIONS: readonly OperationCode[] = [
  'property.consult',
  'parcel.consult',
  'campaign.consult',
  'worker.consult',
  'work_plan.consult',
  'work_plan.create',
  'work_plan.edit',
  'attendance.confirm',
  'actual_work.assignment.record',
  'actual_work.period.record',
  'actual_work.break.record',
  'delivery.departure.record',
  'delivery.record',
  'delivery.arrival.confirm',
  'weighing.record',
  'yield_analysis.record',
  'indicator.operational.consult',
  'document.insurance.consult',
]

/**
 * Financial consultation and complete-ticket / source-attachment access
 * must be enabled or disabled together per Section 2.4 of the report.
 */
export const PAIRED_FINANCIAL_CONSULT_OPERATIONS: readonly OperationCode[] = [
  'indicator.financial.consult',
  'ticket.full.consult',
  'source_attachment.consult',
]

export function hasAllPairedFinancialOperations(
  codes: readonly OperationCode[],
): boolean {
  const unique = new Set<OperationCode>(codes)
  return PAIRED_FINANCIAL_CONSULT_OPERATIONS.every((op) => unique.has(op))
}

export function validatePropertyOperationSet(
  codes: readonly OperationCode[],
): { ok: true; normalised: OperationCode[] } | { ok: false; reason: string } {
  const unique = new Set<OperationCode>(codes)

  for (const required of MANDATORY_MANAGER_OPERATIONS) {
    if (!unique.has(required)) {
      return {
        ok: false,
        reason: `Mandatory operation '${required}' cannot be removed from an active property grant.`,
      }
    }
  }

  const financialCount = PAIRED_FINANCIAL_CONSULT_OPERATIONS.filter((op) =>
    unique.has(op),
  ).length
  if (
    financialCount > 0 &&
    financialCount < PAIRED_FINANCIAL_CONSULT_OPERATIONS.length
  ) {
    return {
      ok: false,
      reason: `Financial consultation operations must be toggled together: ${PAIRED_FINANCIAL_CONSULT_OPERATIONS.join(', ')}.`,
    }
  }

  return { ok: true, normalised: [...unique] }
}
