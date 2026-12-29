import type { DeliveryStatus, ISODateTime } from '../p5.js'
import type { TareDeductionInput } from '../contracts/deliveries.js'
import {
  centsFromDecimal,
  decimalFromCents,
  formatScaledDecimal,
  parseDecimalScaled,
} from './precision.js'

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

export interface NetWeightCalculationResult {
  netWeightBeforeTareKg: string
  cleanNetWeightKg: string
  monetaryDeductionEur: string | null
}

/**
 * Calculates net olive weight after subtracting vehicle tare and applying at most one
 * mutually exclusive dirt/impurity deduction mode:
 * - none: no additional deduction
 * - kg: fixed kilogram deduction subtracted from net weight
 * - percent: percentage deduction applied to (gross - tare)
 * - monetary: economic deduction recorded separately without altering physical weight
 */
export function calculateNetWeightAfterSingleTare(
  grossWeightKg: string | number,
  vehicleTareKg: string | number,
  deduction: TareDeductionInput = { mode: 'none' },
): NetWeightCalculationResult {
  const grossScaled = parseDecimalScaled(grossWeightKg, 10)
  const tareScaled = parseDecimalScaled(vehicleTareKg, 10)
  if (tareScaled < 0n || grossScaled < tareScaled) {
    throw new Error('Gross weight must be greater than or equal to vehicle tare.')
  }

  const netScaled = grossScaled - tareScaled
  const netWeightBeforeTareKg = formatScaledDecimal(netScaled, 10, {
    trimTrailingZeros: true,
  })

  if (deduction.mode === 'none') {
    return {
      netWeightBeforeTareKg,
      cleanNetWeightKg: netWeightBeforeTareKg,
      monetaryDeductionEur: null,
    }
  }

  if (deduction.mode === 'kg') {
    const deductKgScaled = parseDecimalScaled(deduction.kg, 10)
    const cleanScaled = netScaled > deductKgScaled ? netScaled - deductKgScaled : 0n
    return {
      netWeightBeforeTareKg,
      cleanNetWeightKg: formatScaledDecimal(cleanScaled, 10, {
        trimTrailingZeros: true,
      }),
      monetaryDeductionEur: null,
    }
  }

  if (deduction.mode === 'percent') {
    const pctScaled = parseDecimalScaled(deduction.percent, 10)
    const hundredScaled = 100n * 10_000_000_000n
    if (pctScaled < 0n || pctScaled > hundredScaled) {
      throw new Error('Tare percentage must be between 0 and 100.')
    }
    const factorScaled = hundredScaled - pctScaled // scale 10
    // netScaled (scale 10) * factorScaled (scale 10) -> scale 20; divide by 100 * 10^10 -> scale 10
    const denom = 100n * 10_000_000_000n
    const exactProduct = netScaled * factorScaled
    const roundedClean = (exactProduct + denom / 2n) / denom
    return {
      netWeightBeforeTareKg,
      cleanNetWeightKg: formatScaledDecimal(roundedClean, 10, {
        trimTrailingZeros: true,
      }),
      monetaryDeductionEur: null,
    }
  }

  const monetaryCents = centsFromDecimal(deduction.eur)
  return {
    netWeightBeforeTareKg,
    cleanNetWeightKg: netWeightBeforeTareKg,
    monetaryDeductionEur: decimalFromCents(monetaryCents),
  }
}
