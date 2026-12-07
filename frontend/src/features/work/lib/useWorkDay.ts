// Everything the work screens need about one working date: who is expected, their attendance
// decision, their planned assignments and their actual periods.
import { useMemo } from 'react'
import { useList } from '../../../data/hooks'
import type { Attendance, AttendanceStatus, Campaign, ID, ISODate, PlanAssignment, Worker, WorkPeriod } from '../../../mocks/types'
import { buildAreaLookup, type AreaLookup } from './workModel'

export interface DayWorker {
  worker: Worker
  /** The shared decision for this worker and date, or null when none exists yet. */
  attendance: Attendance | null
  status: AttendanceStatus
  /** Planned assignments of this date (any campaign). A plan never counts as actual work. */
  planned: PlanAssignment[]
  /** Actual periods with this working date (any campaign), earliest first. */
  periods: WorkPeriod[]
}

export interface WorkDay {
  isLoading: boolean
  isError: boolean
  refetch: () => void
  /** Selected/expected workers: planned, with an attendance record or with work on the date (BR-018). */
  rows: DayWorker[]
  /** Active workers who are not expected on the date (for adding an unplanned worker, A2). */
  others: Worker[]
  /** True when some plan exists for the date. */
  hasPlan: boolean
  workers: Map<ID, Worker>
  campaigns: Map<ID, Campaign>
  allPeriods: WorkPeriod[]
  lookup: AreaLookup
}

const byName = (a: Worker, b: Worker) => a.fullName.localeCompare(b.fullName, 'es')

export function useWorkDay(date: ISODate): WorkDay {
  const workers = useList('workers')
  const plans = useList('plans')
  const attendance = useList('attendance')
  const periods = useList('workPeriods')
  const properties = useList('properties')
  const parcels = useList('parcels')
  const campaigns = useList('campaigns')
  const queries = [workers, plans, attendance, periods, properties, parcels, campaigns]

  const isLoading = queries.some((q) => q.isLoading)
  const isError = queries.some((q) => q.isError)

  const derived = useMemo(() => {
    const workerList = workers.data ?? []
    const workerMap = new Map(workerList.map((w) => [w.id, w]))
    const dayPlans = (plans.data ?? []).filter((p) => p.date === date)
    const planned = new Map<ID, PlanAssignment[]>()
    for (const plan of dayPlans) for (const a of plan.assignments) planned.set(a.workerId, [...(planned.get(a.workerId) ?? []), a])
    const decisions = new Map((attendance.data ?? []).filter((a) => a.date === date).map((a) => [a.workerId, a]))
    const allPeriods = periods.data ?? []
    const dayPeriods = new Map<ID, WorkPeriod[]>()
    for (const p of allPeriods.filter((p) => p.date === date)) dayPeriods.set(p.workerId, [...(dayPeriods.get(p.workerId) ?? []), p])

    const expectedIds = new Set<ID>([...planned.keys(), ...decisions.keys(), ...dayPeriods.keys()])
    const rows: DayWorker[] = [...expectedIds]
      .map((id) => workerMap.get(id))
      .filter((w): w is Worker => Boolean(w))
      .sort(byName)
      .map((worker) => {
        const decision = decisions.get(worker.id) ?? null
        return {
          worker,
          attendance: decision,
          status: decision?.status ?? 'awaiting',
          planned: planned.get(worker.id) ?? [],
          periods: (dayPeriods.get(worker.id) ?? []).sort((a, b) => a.start.localeCompare(b.start)),
        }
      })
    const others = workerList.filter((w) => w.active && !expectedIds.has(w.id)).sort(byName)
    return {
      rows,
      others,
      hasPlan: dayPlans.length > 0,
      workers: workerMap,
      campaigns: new Map((campaigns.data ?? []).map((c) => [c.id, c])),
      allPeriods,
      lookup: buildAreaLookup(properties.data, parcels.data),
    }
  }, [workers.data, plans.data, attendance.data, periods.data, properties.data, parcels.data, campaigns.data, date])

  return {
    isLoading,
    isError,
    refetch: () => queries.forEach((q) => q.isError && void q.refetch()),
    ...derived,
  }
}
