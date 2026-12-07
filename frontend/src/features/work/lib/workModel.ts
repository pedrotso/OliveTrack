// Business rules of actual work that the screens share: area labels, task names, worked time
// (BR-019, BR-020) and the overlap check (FR-033).
import type { Campaign, ID, ISODateTime, Parcel, Property, TaskType, User, WorkArea, WorkBreak, WorkPeriod } from '../../../mocks/types'
import type { SelectOption } from '../../../components/ui/Select'
import { epoch, formatRange } from './time'

export const taskLabels: Record<TaskType, string> = {
  harvesting: 'Harvesting',
  machinery: 'Machinery',
  pruning: 'Pruning',
  transport: 'Transport',
  general: 'General work',
}

export const taskOptions: SelectOption[] = (Object.keys(taskLabels) as TaskType[]).map((value) => ({ value, label: taskLabels[value] }))

export const isTask = (value: string): value is TaskType => value in taskLabels

/** Stable key for an area, used in selects and drafts. */
export const areaKey = (area: WorkArea) => `${area.propertyId}|${area.parcelId ?? '*'}`

export function parseAreaKey(key: string): WorkArea | null {
  const [propertyId, parcel] = key.split('|')
  if (!propertyId || !parcel) return null
  return { propertyId, parcelId: parcel === '*' ? null : parcel }
}

export interface AreaLookup {
  properties: Map<ID, Property>
  parcels: Map<ID, Parcel>
}

export function buildAreaLookup(properties: Property[] = [], parcels: Parcel[] = []): AreaLookup {
  return { properties: new Map(properties.map((p) => [p.id, p])), parcels: new Map(parcels.map((p) => [p.id, p])) }
}

/** 'Cortijo La Loma · El Pozo', or 'Cortijo La Loma (whole property)'. */
export function areaLabel(area: WorkArea, lookup: AreaLookup): string {
  const property = lookup.properties.get(area.propertyId)?.name ?? 'Unknown property'
  if (!area.parcelId) return `${property} (whole property)`
  return `${property} · ${lookup.parcels.get(area.parcelId)?.name ?? 'Unknown parcel'}`
}

/** Short form for lists: the parcel name, or the property name when it is the whole property. */
export function areaShort(area: WorkArea, lookup: AreaLookup): string {
  if (area.parcelId) return lookup.parcels.get(area.parcelId)?.name ?? 'Unknown parcel'
  return lookup.properties.get(area.propertyId)?.name ?? 'Unknown property'
}

/**
 * Areas where work can be recorded: the campaign coverage (whole property → the property and each of
 * its parcels), limited to the properties the user may act on, without archived parcels.
 */
export function campaignAreaOptions(campaign: Campaign | null, user: User, lookup: AreaLookup): SelectOption[] {
  if (!campaign) return []
  const inScope = (propertyId: ID) => user.propertyScope === 'all' || user.propertyScope.includes(propertyId)
  const options: SelectOption[] = []
  for (const cover of campaign.coverage) {
    if (!inScope(cover.propertyId)) continue
    if (cover.parcelIds === null) {
      options.push({ value: areaKey({ propertyId: cover.propertyId, parcelId: null }), label: areaLabel({ propertyId: cover.propertyId, parcelId: null }, lookup) })
      const parcels = [...lookup.parcels.values()].filter((p) => p.propertyId === cover.propertyId && !p.archived)
      for (const parcel of parcels) options.push({ value: areaKey({ propertyId: cover.propertyId, parcelId: parcel.id }), label: areaLabel({ propertyId: cover.propertyId, parcelId: parcel.id }, lookup) })
    } else {
      for (const parcelId of cover.parcelIds) {
        if (lookup.parcels.get(parcelId)?.archived) continue
        options.push({ value: areaKey({ propertyId: cover.propertyId, parcelId }), label: areaLabel({ propertyId: cover.propertyId, parcelId }, lookup) })
      }
    }
  }
  return options
}

export interface Interval {
  start: number
  end: number
}

/** Positive overlap only: equal consecutive boundaries are allowed (FR-033(b)). */
export const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end

/** An open period (end missing) is checked as a point at its start. */
export const intervalOf = (start: ISODateTime, end: ISODateTime | null): Interval => ({ start: epoch(start), end: epoch(end ?? start) })

/** Length of the union of intervals, in ms. */
function unionLength(intervals: Interval[]): number {
  const sorted = [...intervals].sort((a, b) => a.start - b.start)
  let total = 0
  let current: Interval | null = null
  for (const i of sorted) {
    if (!current || i.start > current.end) {
      if (current) total += current.end - current.start
      current = { ...i }
    } else current.end = Math.max(current.end, i.end)
  }
  if (current) total += current.end - current.start
  return total
}

/**
 * Worked minutes of a period: its length minus the part of its breaks that falls inside it, counted
 * once (BR-020). Breaks recorded here are not counted as working time. Null while the end is missing.
 */
export function workedMinutes(period: { start: ISODateTime; end: ISODateTime | null; breaks: WorkBreak[] }): number | null {
  if (!period.end) return null
  const p = intervalOf(period.start, period.end)
  const inside = period.breaks
    .map((b) => intervalOf(b.start, b.end))
    .map((b) => ({ start: Math.max(b.start, p.start), end: Math.min(b.end, p.end) }))
    .filter((b) => b.end > b.start)
  return Math.round((p.end - p.start - unionLength(inside)) / 60_000)
}

/** A confirmed complete period has a task and an end (FR-031(b)); others are incomplete and not counted. */
export const isComplete = (p: Pick<WorkPeriod, 'task' | 'end'>) => p.task !== null && p.end !== null

export function describePeriod(p: Pick<WorkPeriod, 'start' | 'end' | 'area'>, lookup: AreaLookup, timeZone: string): string {
  return `${formatRange(p.start, p.end, timeZone)} at ${areaShort(p.area, lookup)}`
}

/**
 * Checks a worker's proposed periods against each other and against their other recorded periods, in
 * every area, campaign and adjacent date (FR-033). Returns one message per problem.
 */
export function overlapProblems(
  proposed: { start: ISODateTime; end: ISODateTime | null }[],
  others: WorkPeriod[],
  lookup: AreaLookup,
  timeZone: string,
): string[] {
  const problems: string[] = []
  proposed.forEach((p, i) => {
    const a = intervalOf(p.start, p.end)
    for (const q of proposed.slice(i + 1)) {
      if (overlaps(a, intervalOf(q.start, q.end))) problems.push(`${formatRange(p.start, p.end, timeZone)} overlaps ${formatRange(q.start, q.end, timeZone)} in this entry.`)
    }
    for (const o of others) {
      if (overlaps(a, intervalOf(o.start, o.end))) problems.push(
          `${formatRange(p.start, p.end, timeZone)} overlaps work already recorded: ${describePeriod(o, lookup, timeZone)}.${isComplete(o) ? '' : ' That period is incomplete: complete it from the daily summary instead.'}`,
        )
    }
  })
  return problems
}
