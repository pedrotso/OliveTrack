import type { DeliveryStatus, ISODateTime } from '../p5.js'
import { formatScaledDecimal, parseDecimalScaled } from './precision.js'

/**
 * BR-038: Only Delivered, non-cancelled deliveries contribute to campaign counts,
 * weights, yield, and monetary totals.
 */
export function isDeliveryEligibleForTotals(
  delivery: { deliveryStatus: DeliveryStatus },
): boolean {
  return delivery.deliveryStatus === 'delivered'
}

/**
 * Seconds elapsed between weighing start and end, or null when either timestamp is missing.
 */
export function calculateWeighingElapsedSeconds(
  startedAt: ISODateTime | null,
  endedAt: ISODateTime | null,
): number | null {
  if (!startedAt || !endedAt) return null
  const startMs = Date.parse(startedAt)
  const endMs = Date.parse(endedAt)
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null
  return Math.round((endMs - startMs) / 1000)
}

/**
 * UC-16 A7: Flags discrepancies between computed start-to-end duration and cooperative-printed
 * duration without overwriting either value. Returns computed seconds on mismatch, or null.
 */
export function detectWeighingDurationMismatch(ticket: {
  weighingStartedAt: ISODateTime | null
  weighingEndedAt: ISODateTime | null
  reportedDurationSeconds: number | null
}): number | null {
  const elapsed = calculateWeighingElapsedSeconds(
    ticket.weighingStartedAt,
    ticket.weighingEndedAt,
  )
  if (elapsed === null || ticket.reportedDurationSeconds === null) return null
  return elapsed !== ticket.reportedDurationSeconds ? elapsed : null
}

/**
 * BR-032: assignedWeightKg is the canonical accepted assigned kg (KILOS ASIGNADOS).
 * Never re-multiply by sharecropPct (MEDIANERIA) or reconstruct from total kg.
 */
export function resolveCanonicalAssignedWeightKg(ticket: {
  assignedWeightKg: string | number | null | undefined
}): string | null {
  if (ticket.assignedWeightKg === null || ticket.assignedWeightKg === undefined) {
    return null
  }
  const scaled = parseDecimalScaled(ticket.assignedWeightKg)
  if (scaled <= 0n) return null
  return formatScaledDecimal(scaled, 10, { trimTrailingZeros: true })
}
