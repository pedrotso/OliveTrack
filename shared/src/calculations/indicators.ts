import type {
  DeliveryStatus,
  ID,
  ISODate,
  ISODateTime,
  PersistedAttendanceStatus,
  TaskType,
  ValueClassification,
} from '../p5.js'
import type { CampaignIndicatorsResponse } from '../contracts/indicators.js'
import { isDeliveryEligibleForTotals } from './deliveries.js'
import {
  DEFAULT_DECIMAL_SCALE,
  centsFromDecimal,
  decimalFromCents,
  formatScaledDecimal,
  parseDecimalScaled,
  roundScaledHalfUp,
} from './precision.js'
import {
  type CountableBreakInput,
  calculatePeriodWorkedMs,
  isCompleteWorkPeriod,
  resolveBusinessDate,
} from './workingTime.js'

export interface IndicatorAttendanceInput {
  workerId: ID
  workDate: ISODate
  attendanceStatus: PersistedAttendanceStatus
}

export interface IndicatorAssignmentInput {
  id: ID
  workerId: ID
  campaignId: ID
  propertyId: ID
  parcelId: ID | null
}

export interface IndicatorWorkPeriodInput {
  id: ID
  assignmentId: ID
  workerId: ID
  campaignId: ID
  propertyId: ID
  actualStart: ISODateTime
  actualEnd: ISODateTime | null
  taskCode: TaskType | null
  isPendingLocal?: boolean
}

export interface IndicatorBatchInput {
  propertyId: ID
  parcelId: ID | null
  knownWeightKg: string | number | null
}

export interface IndicatorDeliveryInput {
  id: ID
  campaignId: ID
  deliveryStatus: DeliveryStatus
  deliveredAt: ISODateTime | null
  batches: readonly IndicatorBatchInput[]
  isPendingLocal?: boolean
}

export interface IndicatorTicketInput {
  id: ID
  deliveryId: ID
  assignedWeightKg: string | number | null
}

export interface IndicatorAnalysisInput {
  deliveryId: ID
  yieldPercentage: string | number | null
}

export interface IndicatorValuationInput {
  ticketId: ID
  amount: string | number | null
  currency: string
  valuationStatus: ValueClassification
}

export interface ComputeCampaignIndicatorsInput {
  campaignId: ID
  businessTimezone: string
  from?: ISODate
  to?: ISODate
  /** 'all' for Owner, or specific authorized property IDs for Field Manager. */
  authorizedPropertyIds: readonly ID[] | 'all'
  canConsultFinancial: boolean
  attendances: readonly IndicatorAttendanceInput[]
  assignments: readonly IndicatorAssignmentInput[]
  workPeriods: readonly IndicatorWorkPeriodInput[]
  breaks: readonly CountableBreakInput[]
  deliveries: readonly IndicatorDeliveryInput[]
  tickets: readonly IndicatorTicketInput[]
  analyses: readonly IndicatorAnalysisInput[]
  valuations: readonly IndicatorValuationInput[]
  generatedAt: ISODateTime
  lastSyncedAt: ISODateTime | null
}

function inDateRange(date: ISODate, from?: ISODate, to?: ISODate): boolean {
  if (from && date < from) return false
  if (to && date > to) return false
  return true
}

function isPropertyAllowed(
  propertyId: ID,
  scope: readonly ID[] | 'all',
): boolean {
  return scope === 'all' || scope.includes(propertyId)
}

/**
 * Computes campaign operational, production, weighted yield, and financial indicators
 * following Section 6.4 of the report, BR-019, BR-020, BR-032, BR-033, BR-034, BR-035,
 * BR-037, BR-038, BR-039, and REL-03.
 */
export function computeCampaignIndicators(
  input: ComputeCampaignIndicatorsInput,
): CampaignIndicatorsResponse {
  const {
    campaignId,
    businessTimezone,
    from,
    to,
    authorizedPropertyIds,
    canConsultFinancial,
  } = input

  let partialScope = false
  let pendingLocalChanges = 0

  // 1. Workforce & working hours (H_C, H_{C,w}, H_{C,f}, N_workers, N_days)
  const presentWorkerDates = new Set<string>(
    input.attendances
      .filter((a) => a.attendanceStatus === 'present')
      .map((a) => `${a.workerId}|${a.workDate}`),
  )

  const campaignAssignments = input.assignments.filter((a) => {
    if (a.campaignId !== campaignId) return false
    if (!isPropertyAllowed(a.propertyId, authorizedPropertyIds)) {
      partialScope = true
      return false
    }
    return true
  })

  const campaignPeriods = input.workPeriods.filter((p) => {
    if (p.campaignId !== campaignId) return false
    if (!isPropertyAllowed(p.propertyId, authorizedPropertyIds)) {
      partialScope = true
      return false
    }
    const workDate = resolveBusinessDate(p.actualStart, businessTimezone)
    return inDateRange(workDate, from, to)
  })

  const workerSet = new Set<ID>()
  const workedDaySet = new Set<ISODate>()
  const msByWorker = new Map<ID, number>()
  const msByTask: Record<TaskType, number> = {
    harvesting: 0,
    machinery: 0,
    pruning: 0,
    transport: 0,
    general: 0,
  }
  const assignmentsWithCompletePeriod = new Set<ID>()
  let totalMs = 0
  let incompletePeriodsCount = 0

  // Workers participating via confirmed presence + campaign assignment
  const workersPresentAnyDate = new Set<ID>(
    input.attendances
      .filter((a) => a.attendanceStatus === 'present')
      .map((a) => a.workerId),
  )
  for (const assignment of campaignAssignments) {
    if (workersPresentAnyDate.has(assignment.workerId)) {
      workerSet.add(assignment.workerId)
    }
  }

  for (const period of campaignPeriods) {
    if (period.isPendingLocal) pendingLocalChanges += 1
    const workDate = resolveBusinessDate(period.actualStart, businessTimezone)

    if (!isCompleteWorkPeriod(period) || period.taskCode === null) {
      incompletePeriodsCount += 1
      continue
    }

    const periodMs = calculatePeriodWorkedMs(period, input.breaks)
    if (periodMs === null) {
      incompletePeriodsCount += 1
      continue
    }

    if (presentWorkerDates.has(`${period.workerId}|${workDate}`)) {
      workerSet.add(period.workerId)
    }
    workedDaySet.add(workDate)
    assignmentsWithCompletePeriod.add(period.assignmentId)

    totalMs += periodMs
    msByWorker.set(period.workerId, (msByWorker.get(period.workerId) ?? 0) + periodMs)
    msByTask[period.taskCode] += periodMs
  }

  const incompleteAssignmentsCount = campaignAssignments.filter(
    (a) => !assignmentsWithCompletePeriod.has(a.id),
  ).length

  const minutesByWorker: Record<ID, number> = {}
  for (const [workerId, ms] of msByWorker.entries()) {
    minutesByWorker[workerId] = Math.round(ms / 60_000)
  }

  const minutesByTask: Record<TaskType, number> = {
    harvesting: Math.round(msByTask.harvesting / 60_000),
    machinery: Math.round(msByTask.machinery / 60_000),
    pruning: Math.round(msByTask.pruning / 60_000),
    transport: Math.round(msByTask.transport / 60_000),
    general: Math.round(msByTask.general / 60_000),
  }

  // 2. Deliveries, weights, weighted yield, and monetary totals (BR-038, BR-032, BR-033, BR-034, BR-035)
  const ticketByDelivery = new Map(input.tickets.map((t) => [t.deliveryId, t]))
  const analysisByDelivery = new Map(input.analyses.map((a) => [a.deliveryId, a]))
  const valuationByTicket = new Map(input.valuations.map((v) => [v.ticketId, v]))

  let deliveredCount = 0
  let inTransportCount = 0
  let cancelledCount = 0
  let missingWeightCount = 0
  let missingAnalysisCount = 0
  let missingValuationCount = 0
  let unallocatedMixedCount = 0

  let assignedWeightScaledTotal = 0n
  let knownWeightCount = 0

  // Yield weighted numerator/denominator: scale 20 / scale 10 -> scale 10
  let yieldWeightedNumerator = 0n
  let yieldWeightDenominator = 0n

  let finalCentsTotal = 0n
  let finalCount = 0
  let provisionalCentsTotal = 0n
  let provisionalCount = 0

  for (const delivery of input.deliveries) {
    if (delivery.campaignId !== campaignId) continue

    const allBatchesAllowed =
      delivery.batches.length === 0 ||
      delivery.batches.every((b) => isPropertyAllowed(b.propertyId, authorizedPropertyIds))
    const anyBatchAllowed =
      delivery.batches.length === 0 ||
      delivery.batches.some((b) => isPropertyAllowed(b.propertyId, authorizedPropertyIds))

    if (!anyBatchAllowed) {
      partialScope = true
      continue
    }
    if (!allBatchesAllowed) {
      // Mixed-property delivery where manager lacks access to all disclosed contexts:
      // mark partial scope and do not expose mixed totals without full authority.
      partialScope = true
      continue
    }

    if (delivery.deliveredAt !== null) {
      const arrivalDate = resolveBusinessDate(delivery.deliveredAt, businessTimezone)
      if (!inDateRange(arrivalDate, from, to)) continue
    } else if (from || to) {
      // Pre-arrival delivery has no arrival date yet; exclude when filtered by arrival range
      // unless counting overall campaign in_transport without date cut.
    }

    if (delivery.deliveryStatus === 'cancelled') {
      cancelledCount += 1
      continue
    }

    if (delivery.deliveryStatus === 'in_transport') {
      inTransportCount += 1
      continue
    }

    if (!isDeliveryEligibleForTotals(delivery)) {
      continue
    }

    if (delivery.isPendingLocal) pendingLocalChanges += 1
    deliveredCount += 1

    if (
      delivery.batches.length > 1 &&
      delivery.batches.some((b) => b.knownWeightKg === null)
    ) {
      unallocatedMixedCount += 1
    }

    const ticket = ticketByDelivery.get(delivery.id)
    const assignedWeightScaled =
      ticket && ticket.assignedWeightKg !== null
        ? parseDecimalScaled(ticket.assignedWeightKg, DEFAULT_DECIMAL_SCALE)
        : null

    if (assignedWeightScaled !== null && assignedWeightScaled > 0n) {
      assignedWeightScaledTotal += assignedWeightScaled
      knownWeightCount += 1
    } else {
      missingWeightCount += 1
    }

    const analysis = analysisByDelivery.get(delivery.id)
    const yieldScaled =
      analysis && analysis.yieldPercentage !== null
        ? parseDecimalScaled(analysis.yieldPercentage, DEFAULT_DECIMAL_SCALE)
        : null

    if (
      yieldScaled !== null &&
      assignedWeightScaled !== null &&
      assignedWeightScaled > 0n
    ) {
      yieldWeightedNumerator += assignedWeightScaled * yieldScaled
      yieldWeightDenominator += assignedWeightScaled
    } else {
      missingAnalysisCount += 1
    }

    if (canConsultFinancial) {
      const valuation = ticket ? valuationByTicket.get(ticket.id) : undefined
      if (valuation && valuation.amount !== null) {
        const cents = centsFromDecimal(valuation.amount)
        if (valuation.valuationStatus === 'final') {
          finalCentsTotal += cents
          finalCount += 1
        } else {
          provisionalCentsTotal += cents
          provisionalCount += 1
        }
      } else {
        missingValuationCount += 1
      }
    }
  }

  let weightedYieldPct: string | null = null
  let weightedYieldDisplayPct: string | null = null
  if (yieldWeightDenominator > 0n) {
    const exactYieldScaled =
      (yieldWeightedNumerator + yieldWeightDenominator / 2n) / yieldWeightDenominator
    weightedYieldPct = formatScaledDecimal(exactYieldScaled, DEFAULT_DECIMAL_SCALE, {
      trimTrailingZeros: true,
    })
    const displayScaled = roundScaledHalfUp(exactYieldScaled, DEFAULT_DECIMAL_SCALE, 2)
    weightedYieldDisplayPct = formatScaledDecimal(displayScaled, 2, {
      fixedDecimals: 2,
      trimTrailingZeros: false,
    })
  }

  return {
    campaignId,
    workforce: {
      workerCount: workerSet.size,
      workedDays: workedDaySet.size,
      totalMinutes: Math.round(totalMs / 60_000),
      minutesByWorker,
      minutesByTask,
      incompleteAssignmentsCount,
      incompletePeriodsCount,
    },
    deliveries: {
      deliveredCount,
      inTransportCount,
      cancelledCount,
      assignedWeightKg:
        knownWeightCount > 0
          ? formatScaledDecimal(assignedWeightScaledTotal, DEFAULT_DECIMAL_SCALE, {
              trimTrailingZeros: true,
            })
          : null,
      missingWeightCount,
      weightedYieldPct,
      weightedYieldDisplayPct,
      missingAnalysisCount,
      unallocatedMixedCount,
    },
    financial: canConsultFinancial
      ? {
          finalAmountEur: finalCount > 0 ? decimalFromCents(finalCentsTotal) : null,
          provisionalAmountEur:
            provisionalCount > 0 ? decimalFromCents(provisionalCentsTotal) : null,
          missingValuationCount,
          currency: 'EUR',
        }
      : null,
    freshness: {
      generatedAt: input.generatedAt,
      lastSyncedAt: input.lastSyncedAt,
      isProvisional: pendingLocalChanges > 0,
      pendingLocalChanges,
      partialScope,
    },
  }
}

export interface WorkerActivityPeriodInput {
  id: ID
  workerId: ID
  campaignId: ID
  propertyId: ID
  actualStart: ISODateTime
  actualEnd: ISODateTime | null
  taskCode: TaskType | null
  isPendingLocal?: boolean
}

export interface WorkerActivityResult {
  days: Array<{
    date: ISODate
    totalMinutes: number
    periodIds: ID[]
  }>
  totalMinutes: number
  incompletePeriods: Array<{
    date: ISODate
    periodId: ID
    reason: 'task' | 'open'
  }>
  incompletePresenceDates: ISODate[]
  perCampaign: Array<{
    campaignId: ID
    days: number
    totalMinutes: number
  }>
  pendingCount: number
}

/**
 * Computes chronological worker activity across authorised properties (Section 6.4.4, FR-023).
 */
export function computeWorkerActivity(input: {
  workerId: ID
  businessTimezone: string
  campaignId?: ID | null
  from?: ISODate
  to?: ISODate
  authorizedPropertyIds: readonly ID[] | 'all'
  periods: readonly WorkerActivityPeriodInput[]
  breaks: readonly CountableBreakInput[]
  attendances: readonly IndicatorAttendanceInput[]
}): WorkerActivityResult {
  const {
    workerId,
    businessTimezone,
    campaignId = null,
    from,
    to,
    authorizedPropertyIds,
    periods,
    breaks,
    attendances,
  } = input

  const ownPeriods = periods.filter((p) => p.workerId === workerId)
  const visiblePeriods = ownPeriods.filter((p) => {
    if (campaignId !== null && p.campaignId !== campaignId) return false
    if (!isPropertyAllowed(p.propertyId, authorizedPropertyIds)) return false
    const date = resolveBusinessDate(p.actualStart, businessTimezone)
    return inDateRange(date, from, to)
  })

  const byDate = new Map<ISODate, { ms: number; periodIds: ID[] }>()
  const byCampaign = new Map<ID, { dates: Set<ISODate>; ms: number }>()
  const incompletePeriods: WorkerActivityResult['incompletePeriods'] = []
  let totalMs = 0
  let pendingCount = 0

  for (const period of visiblePeriods) {
    const date = resolveBusinessDate(period.actualStart, businessTimezone)
    if (!isCompleteWorkPeriod(period)) {
      incompletePeriods.push({
        date,
        periodId: period.id,
        reason: period.taskCode === null ? 'task' : 'open',
      })
      continue
    }

    const periodMs = calculatePeriodWorkedMs(period, breaks)
    if (periodMs === null) continue

    totalMs += periodMs
    if (period.isPendingLocal) pendingCount += 1

    const day = byDate.get(date) ?? { ms: 0, periodIds: [] }
    day.ms += periodMs
    day.periodIds.push(period.id)
    byDate.set(date, day)

    const camp = byCampaign.get(period.campaignId) ?? {
      dates: new Set<ISODate>(),
      ms: 0,
    }
    camp.dates.add(date)
    camp.ms += periodMs
    byCampaign.set(period.campaignId, camp)
  }

  const incompletePresenceDates: ISODate[] = []
  if (campaignId === null) {
    // Check ALL own periods (even on properties outside manager scope) so we never
    // hint at work on other properties by falsely labelling a date "noPeriod".
    const datesWithAnyOwnPeriod = new Set(
      ownPeriods.map((p) => resolveBusinessDate(p.actualStart, businessTimezone)),
    )
    for (const attendance of attendances) {
      if (
        attendance.workerId === workerId &&
        attendance.attendanceStatus === 'present' &&
        inDateRange(attendance.workDate, from, to) &&
        !datesWithAnyOwnPeriod.has(attendance.workDate)
      ) {
        incompletePresenceDates.push(attendance.workDate)
      }
    }
  }

  const days = [...byDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, info]) => ({
      date,
      totalMinutes: Math.round(info.ms / 60_000),
      periodIds: info.periodIds,
    }))

  incompletePeriods.sort((a, b) => b.date.localeCompare(a.date))
  incompletePresenceDates.sort((a, b) => b.localeCompare(a))

  return {
    days,
    totalMinutes: Math.round(totalMs / 60_000),
    incompletePeriods,
    incompletePresenceDates,
    perCampaign: [...byCampaign.entries()].map(([id, c]) => ({
      campaignId: id,
      days: c.dates.size,
      totalMinutes: Math.round(c.ms / 60_000),
    })),
    pendingCount,
  }
}
