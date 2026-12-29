// Worker activity in the profile (UC-07 A9, FR-023(c–e), report section "Worker Activity in the Profile").
// Only actual work periods count; plans never do. A period counts when it has its task and an end time.
import { calculatePeriodWorkedMinutes } from '@app/shared'
import type { Attendance, ID, ISODate, User, WorkBreak, WorkPeriod } from '../../../mocks/types'

export interface ActivityFilter {
  workerId: ID
  /** null = every campaign. */
  campaignId: ID | null
  /** Inclusive business dates, '' = open. */
  from: ISODate | ''
  to: ISODate | ''
  /** Property scope of the user: other-property work is never shown. */
  scope: User['propertyScope']
}

export interface ActivityDay {
  date: ISODate
  /** Counted minutes of the day, breaks excluded, not rounded per period. */
  minutes: number
  periods: WorkPeriod[]
}

export type IncompleteReason = 'task' | 'open' | 'noPeriod'

export interface IncompleteEntry {
  date: ISODate
  reason: IncompleteReason
  period: WorkPeriod | null
}

export interface CampaignActivity {
  campaignId: ID
  days: number
  minutes: number
}

export interface WorkerActivity {
  /** Newest first. */
  days: ActivityDay[]
  totalMinutes: number
  incomplete: IncompleteEntry[]
  perCampaign: CampaignActivity[]
  /** Counted periods not yet accepted by the server: totals are provisional. */
  pendingCount: number
}

/** Counted minutes of a complete period: end − start minus union of non-counted breaks (BR-020). */
export function countedMinutes(period: WorkPeriod): number {
  const minutes = calculatePeriodWorkedMinutes(
    {
      workerId: period.workerId,
      actualStart: period.start,
      actualEnd: period.end,
      taskCode: period.task,
    },
    period.breaks.map((b) => ({
      workerId: period.workerId,
      breakStart: b.start,
      breakEnd: b.end,
      countsAsWork: (b as WorkBreak & { countsAsWork?: boolean }).countsAsWork ?? false,
    })),
  )
  return minutes ?? 0
}

export const breakMinutes = (period: WorkPeriod) =>
  period.breaks.reduce((sum, b) => sum + Math.max(0, Date.parse(b.end) - Date.parse(b.start)), 0) / 60000

/** Profile access reveals no work on properties outside the user's scope (FR-023(e)). */
export const inScope = (period: WorkPeriod, scope: User['propertyScope']) => scope === 'all' || scope.includes(period.area.propertyId)

const inRange = (date: ISODate, from: string, to: string) => (!from || date >= from) && (!to || date <= to)

export function computeActivity(periods: WorkPeriod[], attendance: Attendance[], filter: ActivityFilter): WorkerActivity {
  const { workerId, campaignId, from, to, scope } = filter
  const own = periods.filter((p) => p.workerId === workerId)
  const visible = own.filter(
    (p) => (campaignId === null || p.campaignId === campaignId) && inRange(p.date, from, to) && inScope(p, scope),
  )

  const byDate = new Map<ISODate, ActivityDay>()
  const byCampaign = new Map<ID, { dates: Set<ISODate>; minutes: number }>()
  const incomplete: IncompleteEntry[] = []
  let pendingCount = 0

  for (const period of visible) {
    if (period.task === null || period.end === null) {
      incomplete.push({ date: period.date, reason: period.task === null ? 'task' : 'open', period })
      continue
    }
    const minutes = countedMinutes(period)
    const day = byDate.get(period.date) ?? { date: period.date, minutes: 0, periods: [] }
    day.minutes += minutes
    day.periods.push(period)
    byDate.set(period.date, day)
    const campaign = byCampaign.get(period.campaignId) ?? { dates: new Set(), minutes: 0 }
    campaign.dates.add(period.date)
    campaign.minutes += minutes
    byCampaign.set(period.campaignId, campaign)
    if (period.sync !== 'accepted') pendingCount += 1
  }

  // Confirmed presence without any period: visibly incomplete, never zero hours. Attendance has no
  // campaign or area, so it is only shown when no campaign is selected.
  if (campaignId === null) {
    // Any period of the worker, also on properties outside the user's scope, means the day is not
    // "present without work": saying so would hint at work the user may not see.
    const datesWithPeriods = new Set(own.map((p) => p.date))
    for (const a of attendance) {
      if (a.workerId === workerId && a.status === 'present' && inRange(a.date, from, to) && !datesWithPeriods.has(a.date)) {
        incomplete.push({ date: a.date, reason: 'noPeriod', period: null })
      }
    }
  }

  const days = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date))
  for (const day of days) day.periods.sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
  incomplete.sort((a, b) => b.date.localeCompare(a.date))

  return {
    days,
    totalMinutes: days.reduce((sum, d) => sum + d.minutes, 0),
    incomplete,
    perCampaign: [...byCampaign.entries()].map(([id, c]) => ({ campaignId: id, days: c.dates.size, minutes: c.minutes })),
    pendingCount,
  }
}
