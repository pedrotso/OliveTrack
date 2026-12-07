// Read-side helpers for plans (UC-09): labels, work areas, scope and grouping for display.
// A plan is an expectation only: nothing here counts as attendance or actual work (USA-03).
import type { Campaign, ClockTime, ID, Parcel, PlanAssignment, Property, TaskType, User, WorkArea, Worker } from '../../../mocks/types'
import { addDays, dayMonth } from './dates'

export const taskLabels: Record<TaskType, string> = {
  harvesting: 'Harvesting',
  machinery: 'Machinery',
  pruning: 'Pruning',
  transport: 'Transport',
  general: 'General work',
}

export const taskOptions = (Object.keys(taskLabels) as TaskType[]).map((value) => ({ value, label: taskLabels[value] }))

/** Stable string for a work area: property id, then parcel id or empty for the whole property. */
export const areaKey = (area: WorkArea) => `${area.propertyId}|${area.parcelId ?? ''}`

export function parseAreaKey(key: string): WorkArea {
  const [propertyId, parcelId] = key.split('|')
  return { propertyId, parcelId: parcelId || null }
}

export interface ReferenceMaps {
  properties: Map<ID, Property>
  parcels: Map<ID, Parcel>
  workers: Map<ID, Worker>
}

export const byId = <T extends { id: ID }>(rows: T[] | undefined) => new Map((rows ?? []).map((r) => [r.id, r]))

/** "Cañada Honda · Cortijo La Loma" or "Whole property · Cortijo La Loma". */
export function areaLabel(area: WorkArea, refs: Pick<ReferenceMaps, 'properties' | 'parcels'>): string {
  const property = refs.properties.get(area.propertyId)?.name ?? 'Unknown property'
  if (area.parcelId === null) return `Whole property · ${property}`
  return `${refs.parcels.get(area.parcelId)?.name ?? 'Unknown parcel'} · ${property}`
}

export const workerName = (id: ID, workers: Map<ID, Worker>) => workers.get(id)?.fullName ?? 'Unknown worker'

/** Properties the user may see and plan (UC-09 A10). */
export function inScope(user: User, propertyId: ID): boolean {
  return user.propertyScope === 'all' || user.propertyScope.includes(propertyId)
}

/**
 * Areas a plan of this campaign may use (UC-08 A3): the whole property and its active parcels where the
 * campaign covers the whole property, otherwise only the covered parcels. Limited to the user's scope.
 */
export function coverageAreas(campaign: Campaign, refs: Pick<ReferenceMaps, 'parcels'>, user: User): WorkArea[] {
  const areas: WorkArea[] = []
  for (const cover of campaign.coverage) {
    if (!inScope(user, cover.propertyId)) continue
    if (cover.parcelIds === null) {
      areas.push({ propertyId: cover.propertyId, parcelId: null })
      for (const parcel of refs.parcels.values()) {
        if (parcel.propertyId === cover.propertyId && !parcel.archived) areas.push({ propertyId: cover.propertyId, parcelId: parcel.id })
      }
    } else {
      for (const id of cover.parcelIds) areas.push({ propertyId: cover.propertyId, parcelId: id })
    }
  }
  return areas
}

// ---- Periods -------------------------------------------------------------------------------------

export const toMinutes = (time: ClockTime) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

/** End earlier than start: the period continues into the next day and belongs to its start date (A10). */
export const crossesMidnight = (a: Pick<PlanAssignment, 'start' | 'end'>) =>
  a.start !== null && a.end !== null && toMinutes(a.end) < toMinutes(a.start)

/** Minutes from 00:00 of the plan's date; null when the period is not fully known. */
export function interval(a: Pick<PlanAssignment, 'start' | 'end'>, dayOffset = 0): [number, number] | null {
  if (!a.start || !a.end) return null
  const start = toMinutes(a.start)
  let end = toMinutes(a.end)
  if (end <= start) end += 24 * 60
  return [start + dayOffset * 1440, end + dayOffset * 1440]
}

/** Equal consecutive boundaries are allowed (FR-026 b). */
export const overlaps = (a: [number, number], b: [number, number]) => a[0] < b[1] && b[0] < a[1]

export const hasMissingHours = (a: PlanAssignment) => a.start === null || a.end === null

/** "08:00–16:30", "18:00–01:30 (16/12)" for a period ending the next day. */
export function periodText(a: Pick<PlanAssignment, 'start' | 'end'>, date: string): string {
  if (!a.start || !a.end) return ''
  return crossesMidnight(a) ? `${a.start}–${a.end} (${dayMonth(addDays(date, 1))})` : `${a.start}–${a.end}`
}

// ---- Grouping for display -------------------------------------------------------------------------

export interface PlanLine {
  task: TaskType | null
  start: ClockTime | null
  end: ClockTime | null
  breakMinutes: number | null
  workerIds: ID[]
}

export interface AreaGroup {
  key: string
  area: WorkArea
  workerIds: Set<ID>
  lines: PlanLine[]
}

/** Assignments by work area, then by identical task, period and break, largest area first. */
export function groupByArea(assignments: PlanAssignment[]): AreaGroup[] {
  const groups = new Map<string, AreaGroup>()
  for (const a of assignments) {
    const key = areaKey(a.area)
    let group = groups.get(key)
    if (!group) {
      group = { key, area: a.area, workerIds: new Set(), lines: [] }
      groups.set(key, group)
    }
    group.workerIds.add(a.workerId)
    let line = group.lines.find((l) => l.task === a.task && l.start === a.start && l.end === a.end && l.breakMinutes === a.breakMinutes)
    if (!line) {
      line = { task: a.task, start: a.start, end: a.end, breakMinutes: a.breakMinutes, workerIds: [] }
      group.lines.push(line)
    }
    line.workerIds.push(a.workerId)
  }
  const sorted = [...groups.values()].sort((a, b) => b.workerIds.size - a.workerIds.size)
  for (const group of sorted) {
    group.lines.sort((a, b) => (a.start ?? '99').localeCompare(b.start ?? '99') || b.workerIds.length - a.workerIds.length)
  }
  return sorted
}

export const countWorkers = (assignments: { workerId: ID }[]) => new Set(assignments.map((a) => a.workerId)).size
export const countAreas = (assignments: { area: WorkArea }[]) =>new Set(assignments.map((a) => areaKey(a.area))).size

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
