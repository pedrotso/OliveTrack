import type { ISODate, ISODateTime, TaskType } from '../p5.js'

export interface TimeInterval {
  startMs: number
  endMs: number
}

export interface CountableWorkPeriodInput {
  id?: string
  workerId: string
  actualStart: ISODateTime
  actualEnd: ISODateTime | null
  taskCode: TaskType | null
}

export interface CountableBreakInput {
  workerId: string
  breakStart: ISODateTime
  breakEnd: ISODateTime
  countsAsWork: boolean
}

export interface PeriodOverlapProblem {
  kind: 'internal' | 'existing'
  firstIndex: number
  secondIndex: number
  firstStart: ISODateTime
  firstEnd: ISODateTime | null
  secondStart: ISODateTime
  secondEnd: ISODateTime | null
}

/**
 * Positive overlap only: equal consecutive boundaries (e.g. 08:00-12:00 and 12:00-16:00)
 * are explicitly allowed per FR-033(b).
 */
export function intervalsOverlap(a: TimeInterval, b: TimeInterval): boolean {
  return a.startMs < b.endMs && b.startMs < a.endMs
}

export function intervalFromInstants(
  start: ISODateTime,
  end: ISODateTime | null,
): TimeInterval {
  const startMs = Date.parse(start)
  const endMs = end !== null ? Date.parse(end) : startMs
  return { startMs, endMs }
}

/**
 * Computes the length in milliseconds of the union of intervals.
 * Prevents duplicate deductions when non-counted breaks overlap (BR-020).
 */
export function unionIntervalMs(intervals: readonly TimeInterval[]): number {
  if (intervals.length === 0) return 0
  const sorted = [...intervals]
    .filter((interval) => interval.endMs > interval.startMs)
    .sort((a, b) => a.startMs - b.startMs)

  if (sorted.length === 0) return 0

  let totalMs = 0
  let currentStart = sorted[0].startMs
  let currentEnd = sorted[0].endMs

  for (let i = 1; i < sorted.length; i += 1) {
    const next = sorted[i]
    if (next.startMs > currentEnd) {
      totalMs += currentEnd - currentStart
      currentStart = next.startMs
      currentEnd = next.endMs
    } else if (next.endMs > currentEnd) {
      currentEnd = next.endMs
    }
  }

  totalMs += currentEnd - currentStart
  return totalMs
}

/**
 * A confirmed complete actual work period has both a taskCode and an actualEnd (FR-031(b)).
 */
export function isCompleteWorkPeriod(
  period: Pick<CountableWorkPeriodInput, 'actualEnd' | 'taskCode'>,
): boolean {
  return period.actualEnd !== null && period.taskCode !== null
}

/**
 * Computes exact worked milliseconds for a single period:
 * h_i = duration(W_i) - duration(W_i ∩ B_{w(i)})
 * where B_{w(i)} is the union of non-counted breaks for the same worker (BR-020).
 * Returns null for incomplete periods (missing end or task).
 */
export function calculatePeriodWorkedMs(
  period: CountableWorkPeriodInput,
  breaks: readonly CountableBreakInput[],
): number | null {
  if (!isCompleteWorkPeriod(period) || period.actualEnd === null) {
    return null
  }

  const periodStartMs = Date.parse(period.actualStart)
  const periodEndMs = Date.parse(period.actualEnd)
  if (!Number.isFinite(periodStartMs) || !Number.isFinite(periodEndMs) || periodEndMs <= periodStartMs) {
    return 0
  }

  const intersections: TimeInterval[] = []
  for (const pause of breaks) {
    if (pause.workerId !== period.workerId || pause.countsAsWork) {
      continue
    }
    const breakStartMs = Date.parse(pause.breakStart)
    const breakEndMs = Date.parse(pause.breakEnd)
    if (!Number.isFinite(breakStartMs) || !Number.isFinite(breakEndMs)) {
      continue
    }
    const startMs = Math.max(breakStartMs, periodStartMs)
    const endMs = Math.min(breakEndMs, periodEndMs)
    if (endMs > startMs) {
      intersections.push({ startMs, endMs })
    }
  }

  const deductedMs = unionIntervalMs(intersections)
  return Math.max(0, periodEndMs - periodStartMs - deductedMs)
}

/**
 * Exact worked minutes of a period without per-period rounding (BR-019).
 * Returns null when the period is incomplete.
 */
export function calculatePeriodWorkedMinutes(
  period: CountableWorkPeriodInput,
  breaks: readonly CountableBreakInput[],
): number | null {
  const ms = calculatePeriodWorkedMs(period, breaks)
  return ms === null ? null : ms / 60_000
}

/**
 * Sums elapsed milliseconds across all complete periods first, converting to whole
 * minutes only once at the aggregate total level (BR-019: never round per period).
 */
export function sumPeriodsWorkedMinutes(
  periods: readonly CountableWorkPeriodInput[],
  breaks: readonly CountableBreakInput[],
): number {
  let totalMs = 0
  for (const period of periods) {
    const ms = calculatePeriodWorkedMs(period, breaks)
    if (ms !== null) {
      totalMs += ms
    }
  }
  return Math.round(totalMs / 60_000)
}

/**
 * Formats whole minutes as '7 h 30 min', '8 h', or '45 min' (Section 6.4.2).
 */
export function formatHoursAndMinutes(totalMinutes: number): string {
  const safeMinutes = Math.max(0, Math.round(totalMinutes))
  const hours = Math.floor(safeMinutes / 60)
  const minutes = safeMinutes % 60
  if (hours === 0) return `${minutes} min`
  if (minutes === 0) return `${hours} h`
  return `${hours} h ${String(minutes).padStart(2, '0')} min`
}

/**
 * Resolves the canonical business working date ('YYYY-MM-DD') of an instant
 * in the workspace's configured IANA timezone (BR-019, BR-043).
 */
export function resolveBusinessDate(
  instantIso: ISODateTime,
  businessTimezone: string,
): ISODate {
  const date = new Date(instantIso)
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid instant: '${instantIso}'`)
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: businessTimezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

/**
 * Checks proposed intervals against each other and against a worker's existing periods (FR-033).
 */
export function findPeriodOverlapProblems(
  proposed: readonly { start: ISODateTime; end: ISODateTime | null }[],
  existing: readonly { start: ISODateTime; end: ISODateTime | null }[],
): PeriodOverlapProblem[] {
  const problems: PeriodOverlapProblem[] = []

  for (let i = 0; i < proposed.length; i += 1) {
    const a = intervalFromInstants(proposed[i].start, proposed[i].end)
    for (let j = i + 1; j < proposed.length; j += 1) {
      const b = intervalFromInstants(proposed[j].start, proposed[j].end)
      if (intervalsOverlap(a, b)) {
        problems.push({
          kind: 'internal',
          firstIndex: i,
          secondIndex: j,
          firstStart: proposed[i].start,
          firstEnd: proposed[i].end,
          secondStart: proposed[j].start,
          secondEnd: proposed[j].end,
        })
      }
    }

    for (let k = 0; k < existing.length; k += 1) {
      const b = intervalFromInstants(existing[k].start, existing[k].end)
      if (intervalsOverlap(a, b)) {
        problems.push({
          kind: 'existing',
          firstIndex: i,
          secondIndex: k,
          firstStart: proposed[i].start,
          firstEnd: proposed[i].end,
          secondStart: existing[k].start,
          secondEnd: existing[k].end,
        })
      }
    }
  }

  return problems
}
