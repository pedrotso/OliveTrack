// Work plans for 5 days (2 past, today, 2 future) of the main in-progress campaign. A plan never
// counts as actual work. Covers: multi-area plan, missing hours and task, a period that crosses
// midnight and a minimal plan (areas only, no hours).
import type { ClockTime, PlannedBreak, PlanAssignment, TaskType, WorkArea, WorkPlan } from '../types'
import { campaignId } from './campaigns'
import { range, type FixtureContext } from './context'
import { mockId, WS_MAIN, WS_SECOND } from './ids'
import { parcelId, propertyId } from './properties'
import { workerId } from './workers'

export const planId = (n: number) => mockId('plan', n)

/** Area on a parcel, or on the whole property when parcel is omitted. */
export const area = (property: number, parcel?: number): WorkArea => ({
  propertyId: propertyId(property),
  parcelId: parcel === undefined ? null : parcelId(parcel),
})


function assign(
  workers: number[], where: WorkArea, task: TaskType | null,
  start: ClockTime | null = '08:00', end: ClockTime | null = '16:30',
  breaks: PlannedBreak[] | null = [{ start: '10:30', end: '11:00', countsAsWork: false }],
): PlanAssignment[] {
  const plannedBreaks = start && end ? (breaks ?? []) : []
  const breakMinutes = plannedBreaks.reduce((sum, item) => {
    const [startHour, startMinute] = item.start.split(':').map(Number)
    const [endHour, endMinute] = item.end.split(':').map(Number)
    let endAt = endHour * 60 + endMinute
    const startAt = startHour * 60 + startMinute
    if (endAt <= startAt) endAt += 24 * 60
    return sum + endAt - startAt
  }, 0)
  return workers.map((n) => ({ workerId: workerId(n), area: where, task, start, end, breakMinutes: plannedBreaks.length ? breakMinutes : null, breaks: plannedBreaks }))
}

export function buildPlans({ meta, day }: FixtureContext): WorkPlan[] {
  const c1 = campaignId(1)
  return [
    {
      ...meta(WS_MAIN, planId(1), 'accepted', -3, 2),
      campaignId: c1,
      date: day(-2),
      assignments: [
        ...assign([1, 2], area(1), 'transport', '08:00', '17:00'),
        ...assign([3], area(1, 2), 'machinery'),
        ...assign([4], area(2, 5), 'machinery'),
        ...assign(range(5, 11), area(1, 2), 'harvesting'),
        ...assign(range(12, 18), area(2, 5), 'harvesting'),
      ],
    },
    {
      // Missing information: the screens must show what is incomplete, not invent it.
      ...meta(WS_MAIN, planId(2), 'review', -2, 3),
      campaignId: c1,
      date: day(-1),
      assignments: [
        ...assign([1], area(1), 'transport', '08:00', '16:00'),
        ...assign([2], area(1), 'transport', '16:00', '00:45', [{ start: '20:00', end: '20:30', countsAsWork: false }]),
        ...assign([3, 4], area(1, 3), 'machinery'),
        ...assign(range(5, 13), area(1, 3), 'harvesting'),
        ...assign([14, 17, 18], area(2, 6), 'harvesting'),
        ...assign([19, 20], area(2, 6), null, null, null, null),
        ...assign([21], area(2, 6), 'harvesting', '08:00', null, null),
      ],
    },
    {
      ...meta(WS_MAIN, planId(3), 'accepted', -1, 1),
      campaignId: c1,
      date: day(0),
      assignments: [
        ...assign([1], area(1), 'transport', '07:30', '16:00'),
        // Night trip to the cooperative: crosses midnight, stays on today's date.
        ...assign([2], area(1), 'transport', '18:00', '01:30'),
        ...assign([3], area(1), 'machinery'),
        ...assign([4], area(1, 3), 'machinery'),
        ...assign(range(5, 12), area(1, 3), 'harvesting'),
        ...assign([...range(13, 19), 22, 23], area(1, 1), 'harvesting'),
      ],
    },
    {
      // Minimal plan: who and where, nothing else yet. Created on the phone.
      ...meta(WS_MAIN, planId(4), 'local', 0, 1),
      campaignId: c1,
      date: day(1),
      // Worker 25 was deactivated after this plan was made: the schedule must flag it.
      assignments: assign([...range(5, 10), 25], area(1, 3), null, null, null, null),
    },
    {
      ...meta(WS_MAIN, planId(5), 'sending', 0, 1),
      campaignId: c1,
      date: day(2),
      assignments: [
        ...assign([1], area(2), 'transport', '08:00', '17:00'),
        ...assign([3], area(2, 6), 'machinery', '08:00', '16:30', [{ start: '12:00', end: '12:45', countsAsWork: false }]),
        ...assign(range(5, 14), area(2, 6), 'harvesting', '08:00', '16:30', [{ start: '12:00', end: '12:45', countsAsWork: false }]),
      ],
    },
    {
      ...meta(WS_SECOND, planId(901), 'accepted', -1),
      campaignId: campaignId(901),
      date: day(0),
      assignments: [
        { workerId: workerId(901), area: area(901), task: 'transport', start: '08:00', end: '15:00', breakMinutes: 30, breaks: [{ start: '10:30', end: '11:00', countsAsWork: false }] },
        { workerId: workerId(902), area: area(901, 901), task: 'harvesting', start: '08:00', end: '15:00', breakMinutes: 30, breaks: [{ start: '10:30', end: '11:00', countsAsWork: false }] },
      ],
    },
  ]
}
