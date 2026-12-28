// Attendance and actual work for the last 5 days (4 past days and today). Covers present, absent
// and awaiting (several today), individual breaks, a worker in two areas on one day, a period
// without task, a period that crosses midnight, a corrected period and open periods today.
import type { Attendance, AttendanceStatus, ClockTime, ID, SyncState, TaskType, WorkArea, WorkBreak, WorkPeriod } from '../types'
import { campaignId } from './campaigns'
import { range, type FixtureContext } from './context'
import { mockId, WS_MAIN, WS_SECOND } from './ids'
import { area } from './plans'
import { workerId } from './workers'

export const attendanceId = (n: number) => mockId('attendance', n)
export const workPeriodId = (n: number) => mockId('workPeriod', n)

const FIELD_MANAGER = mockId('user', 3)
// Worker 10 can drive but harvests in these days.
const DRIVERS = new Set([1, 2])
const MACHINERY = new Set([3, 4, 16])

const taskFor = (n: number): TaskType => (DRIVERS.has(n) ? 'transport' : MACHINERY.has(n) ? 'machinery' : 'harvesting')

interface DayRoster {
  offset: number
  present: number[]
  absent: number[]
  awaiting?: number[]
  /** Harvesting area per worker; drivers and machinery follow the same rule. */
  areaOf: (n: number) => WorkArea
}

const without = (list: number[], ...drop: number[]) => list.filter((n) => !drop.includes(n))

// Main campaign rosters. Workers 15 and 16 work in campaign 2 yesterday (see below).
const rosters: DayRoster[] = [
  { offset: -4, present: without(range(1, 14), 9), absent: [9], areaOf: () => area(1, 1) },
  { offset: -3, present: without(range(1, 16), 12), absent: [12], areaOf: (n) => (n >= 5 && n <= 10 ? area(1, 1) : area(1, 2)) },
  { offset: -2, present: without(range(1, 18), 6), absent: [6], areaOf: (n) => (n <= 3 || (n >= 5 && n <= 11) ? area(1, 2) : area(2, 5)) },
  {
    offset: -1,
    present: [...range(1, 13), 18, 19, 20, 21, 22],
    absent: [14, 17],
    areaOf: (n) => (n <= 13 ? area(1, 3) : area(2, 6)),
  },
  { offset: 0, present: [1, 2, 3, 4, 5, 6, 23], absent: [19], awaiting: [...range(7, 18), 22], areaOf: (n) => (n <= 12 ? area(1, 3) : area(1, 1)) },
]

/** Individual breaks: most take 30 min at a staggered time, some split it, some take none. */
function breaksFor(n: number, at: (time: ClockTime) => string): WorkBreak[] {
  if (n % 7 === 0) return []
  if (n % 5 === 0) {
    return [
      { start: at('11:00'), end: at('11:20') },
      { start: at('14:00'), end: at('14:15') },
    ]
  }
  const start = ['11:00', '11:15', '11:30'][n % 3]
  const end = ['11:30', '11:45', '12:00'][n % 3]
  return [{ start: at(start), end: at(end) }]
}

export function buildAttendance({ meta, day }: FixtureContext): Attendance[] {
  const out: Attendance[] = []
  let seq = 0
  const add = (ws: ID, worker: ID, offset: number, status: AttendanceStatus, sync: SyncState) => {
    seq += 1
    out.push({ ...meta(ws, attendanceId(seq), sync, offset), workerId: worker, date: day(offset), status })
  }
  for (const r of rosters) {
    const today = r.offset === 0
    for (const n of r.present) {
      let sync: SyncState = 'accepted'
      if (n === 21 && r.offset === -1) sync = 'review' // recorded twice from two phones
      if (today) sync = n === 1 ? 'accepted' : n === 2 ? 'sending' : 'local'
      add(WS_MAIN, workerId(n), r.offset, 'present', sync)
    }
    for (const n of r.absent) add(WS_MAIN, workerId(n), r.offset, 'absent', today ? 'local' : 'accepted')
    for (const n of r.awaiting ?? []) add(WS_MAIN, workerId(n), r.offset, 'awaiting', 'accepted')
  }
  // Workers 15 and 16 were on the other campaign yesterday.
  for (const n of [15, 16]) add(WS_MAIN, workerId(n), -1, 'present', 'accepted')
  add(WS_SECOND, workerId(901), -1, 'present', 'accepted')
  add(WS_SECOND, workerId(902), -1, 'present', 'accepted')
  add(WS_SECOND, workerId(903), -1, 'absent', 'accepted')
  return out
}

export function buildWorkPeriods({ meta, day, at }: FixtureContext): WorkPeriod[] {
  const out: WorkPeriod[] = []
  let seq = 0
  const add = (fields: Omit<WorkPeriod, 'id' | 'workspaceId' | 'revision' | 'sync' | 'updatedAt' | 'date'> & { offset: number; sync?: SyncState; ws?: ID; revision?: number }) => {
    const { offset, sync = 'accepted', ws = WS_MAIN, revision = 1, ...rest } = fields
    seq += 1
    out.push({ ...meta(ws, workPeriodId(seq), sync, offset, revision), date: day(offset), ...rest })
  }
  const c1 = campaignId(1)

  for (const r of rosters) {
    const t = (time: ClockTime) => at(r.offset, time)
    for (const n of r.present) {
      const task = taskFor(n)
      const startTime: ClockTime = task === 'transport' ? '07:30' : '08:00'
      const base = { campaignId: c1, workerId: workerId(n), correctedBy: null, correctionReason: null }

      if (r.offset === 0) {
        // Today: periods still open; one sending, one accepted, the rest only on the phone.
        add({ ...base, offset: 0, area: r.areaOf(n), task, start: t(startTime), end: null, breaks: [], sync: n === 1 ? 'accepted' : n === 2 ? 'sending' : 'local' })
        continue
      }
      if (r.offset === -1 && n === 5) {
        // Same worker, two areas on the same day.
        add({ ...base, offset: -1, area: area(1, 3), task, start: t('08:00'), end: t('12:30'), breaks: [{ start: t('10:30'), end: t('10:45') }] })
        add({ ...base, offset: -1, area: area(2, 6), task, start: t('13:30'), end: t('17:00'), breaks: [] })
        continue
      }
      if (r.offset === -1 && n === 2) {
        // Night trip that crosses midnight: dated by its start.
        add({ ...base, offset: -1, area: area(1), task, start: t('16:00'), end: at(0, '00:45'), breaks: [{ start: t('20:00'), end: t('20:30') }] })
        continue
      }
      if (r.offset === -1 && n === 8) {
        // Task missing: not a valid confirmed period until someone completes it.
        add({ ...base, offset: -1, area: r.areaOf(n), task: null, start: t('08:00'), end: t('16:30'), breaks: breaksFor(n, t), sync: 'review' })
        continue
      }
      if (r.offset === -2 && n === 7) {
        add({
          ...base, offset: -2, area: r.areaOf(n), task, start: t('08:00'), end: t('15:00'), breaks: breaksFor(n, t), revision: 2,
          correctedBy: FIELD_MANAGER, correctionReason: 'End time corrected: left at 15:00 for a medical appointment, not 16:30.',
        })
        continue
      }
      const end: ClockTime = task === 'transport' ? '17:00' : '16:30'
      add({ ...base, offset: r.offset, area: r.areaOf(n), task, start: t(startTime), end: t(end), breaks: breaksFor(n, t) })
    }
  }

  // Campaign 2 (Haza del Molino, whole property) yesterday.
  const t1 = (time: ClockTime) => at(-1, time)
  for (const n of [15, 16]) {
    add({ campaignId: campaignId(2), workerId: workerId(n), offset: -1, area: area(3), task: taskFor(n), start: t1('08:30'), end: t1('16:00'), breaks: breaksFor(n, t1), correctedBy: null, correctionReason: null })
  }
  for (const n of [901, 902]) {
    add({
      ws: WS_SECOND, campaignId: campaignId(901), workerId: workerId(n), offset: -1, area: n === 901 ? area(901) : area(901, 901),
      task: n === 901 ? 'transport' : 'harvesting', start: t1('08:00'), end: t1('15:00'), breaks: [], correctedBy: null, correctionReason: null,
    })
  }
  return out
}
