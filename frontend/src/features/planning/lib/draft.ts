// Write-side model of the plan form (UC-08): group values with individual overrides, conversion from
// and to plan assignments, reuse of plans and actual work, and validation (FR-024 to FR-026).
import type { ID, ISODate, PlanAssignment, PlannedBreak, TaskType, WorkPeriod, WorkPlan, Worker } from '../../../mocks/types'
import { formatTime } from '../../../lib/format'
import { addDays, dayMonth } from './dates'
import { areaKey, interval, overlaps, parseAreaKey, toMinutes, workerName } from './planning'

/** One planned assignment of a worker as typed in the form. Empty strings mean "not decided yet". */
export interface Part {
  areaKey: string
  task: TaskType | ''
  start: string
  end: string
  /** The user says the period ends after midnight; the end time is then on the next day. */
  nextDay: boolean
  breaks: PlannedBreak[]
}

export interface Draft {
  dates: ISODate[]
  areaKeys: string[]
  workerIds: ID[]
  /** Group values (step 4); `areaKey` is the area for workers without individual changes. */
  defaults: Part
  /** Workers with individual changes (A2); one part per area they work in that day (A3). */
  custom: Record<ID, Part[]>
}

export const emptyPart = (area = ''): Part => ({ areaKey: area, task: '', start: '', end: '', nextDay: false, breaks: [] })

export const emptyDraft = (dates: ISODate[] = []): Draft => ({ dates, areaKeys: [], workerIds: [], defaults: emptyPart(), custom: {} })

const samePart = (a: Part, b: Part) => JSON.stringify(a) === JSON.stringify(b)

const partFrom = (a: PlanAssignment): Part => ({
  areaKey: areaKey(a.area),
  task: a.task ?? '',
  start: a.start ?? '',
  end: a.end ?? '',
  nextDay: Boolean(a.start && a.end && toMinutes(a.end) < toMinutes(a.start)),
  breaks: a.breaks.map((plannedBreak) => ({ ...plannedBreak })),
})

/** The area the group values apply to: the chosen one if still selected, else the first selected area. */
export const groupArea = (draft: Draft) => (draft.areaKeys.includes(draft.defaults.areaKey) ? draft.defaults.areaKey : (draft.areaKeys[0] ?? ''))

export const partsOf = (draft: Draft, workerId: ID): Part[] => draft.custom[workerId] ?? [{ ...draft.defaults, areaKey: groupArea(draft) }]

/** Areas, workers, group values (the most common single assignment) and individual differences. */
export function draftFromAssignments(assignments: PlanAssignment[], dates: ISODate[]): Draft {
  const areaKeys = [...new Set(assignments.map((a) => areaKey(a.area)))]
  const workerIds = [...new Set(assignments.map((a) => a.workerId))]
  const partsByWorker = new Map(workerIds.map((id) => [id, assignments.filter((a) => a.workerId === id).map(partFrom)]))

  const counts = new Map<string, { part: Part; n: number }>()
  for (const parts of partsByWorker.values()) {
    if (parts.length !== 1) continue
    const key = JSON.stringify(parts[0])
    const entry = counts.get(key) ?? { part: parts[0], n: 0 }
    entry.n += 1
    counts.set(key, entry)
  }
  const defaults = [...counts.values()].sort((a, b) => b.n - a.n)[0]?.part ?? emptyPart(areaKeys[0] ?? '')

  const custom: Record<ID, Part[]> = {}
  for (const [id, parts] of partsByWorker) {
    if (parts.length !== 1 || !samePart(parts[0], defaults)) custom[id] = parts
  }
  return { dates, areaKeys, workerIds, defaults, custom }
}

export function assignmentsFromDraft(draft: Draft): PlanAssignment[] {
  return draft.workerIds.flatMap((workerId) =>
    partsOf(draft, workerId).map((p) => ({
      workerId,
      area: parseAreaKey(p.areaKey),
      task: p.task || null,
      start: p.start || null,
      end: p.end || null,
      breakMinutes: p.breaks.length ? minutesInBreaks(p.breaks) : null,
      breaks: p.breaks.map((plannedBreak) => ({ ...plannedBreak })),
    })),
  )
}

/** Actual work of a past day as planning proposals (A6). Attendance and confirmation are not copied. */
export function assignmentsFromWork(periods: WorkPeriod[], timeZone: string): PlanAssignment[] {
  return periods.map((p) => {
    const start = formatTime(p.start, timeZone)
    const end = p.end ? formatTime(p.end, timeZone) : null
    const breaks = p.breaks.map((plannedBreak) => ({
      start: formatTime(plannedBreak.start, timeZone),
      end: formatTime(plannedBreak.end, timeZone),
      countsAsWork: false,
    }))
    const breakMinutes = minutesInBreaks(breaks)
    return { workerId: p.workerId, area: p.area, task: p.task, start, end, breakMinutes: breaks.length ? breakMinutes : null, breaks }
  })
}

export function minutesInBreaks(breaks: PlannedBreak[]): number {
  return breaks.reduce((sum, plannedBreak) => {
    const start = toMinutes(plannedBreak.start)
    let end = toMinutes(plannedBreak.end)
    if (end <= start) end += 24 * 60
    return sum + end - start
  }, 0)
}

// ---- Merging into existing plans (A7) -----------------------------------------------------------

export type ExistingChoice = 'merge' | 'replace'

/**
 * Merge keeps the existing assignments of workers not in the proposal and replaces those of the workers
 * in it. Replace keeps only the proposal. Either way, assignments the user cannot see stay as they were.
 */
export function combine(existing: PlanAssignment[], proposal: PlanAssignment[], choice: ExistingChoice, visible: (a: PlanAssignment) => boolean): PlanAssignment[] {
  const proposed = new Set(proposal.map((a) => a.workerId))
  const kept = existing.filter((a) => !visible(a) || (choice === 'merge' && !proposed.has(a.workerId)))
  return [...kept, ...proposal]
}

// ---- Validation ----------------------------------------------------------------------------------

export type Errors = Record<string, string>

function validatePart(part: Part, prefix: string, errors: Errors, needsHours: boolean, areaKeys: string[]) {
  if (!areaKeys.includes(part.areaKey)) errors[`${prefix}.area`] = 'Choose one of the selected work areas.'
  if (needsHours && (!part.start || !part.end)) {
    errors[`${prefix}.${part.start ? 'end' : 'start'}`] = 'Enter start and end: a worker in two areas on one day needs hours for each.'
  }
  if (part.start && part.end) {
    const s = toMinutes(part.start)
    const e = toMinutes(part.end)
    if (!part.nextDay && e <= s) errors[`${prefix}.end`] = `End must be after the start (${part.start}). If work goes past midnight, tick "Ends next day".`
    if (part.nextDay && e >= s) errors[`${prefix}.end`] = `A period that ends the next day must end before ${part.start}: it can't last 24 hours or more.`
    const periodEnd = e <= s ? e + 1440 : e
    const used: [number, number][] = []
    for (const [index, plannedBreak] of part.breaks.entries()) {
      const breakStart = plannedBreak.start ? toMinutes(plannedBreak.start) : -1
      let breakEnd = plannedBreak.end ? toMinutes(plannedBreak.end) : -1
      if (!plannedBreak.start || !plannedBreak.end) {
        errors[`${prefix}.break.${index}`] = 'Enter both the break start and end, or remove this break.'
        continue
      }
      let startAt = breakStart
      if (startAt < s) startAt += 1440
      if (breakEnd <= breakStart) breakEnd += 1440
      else if (breakEnd < startAt) breakEnd += 1440
      if (startAt < s || breakEnd > periodEnd || breakEnd <= startAt) {
        errors[`${prefix}.break.${index}`] = 'The break must fit inside the planned work period.'
        continue
      }
      if (used.some(([a, b]) => startAt < b && a < breakEnd)) {
        errors[`${prefix}.break.${index}`] = 'Breaks cannot overlap.'
      }
      used.push([startAt, breakEnd])
    }
  } else if (part.nextDay) {
    errors[`${prefix}.end`] = 'Enter start and end for work that ends the next day.'
  } else if (part.breaks.length > 0) {
    errors[`${prefix}.break.0`] = 'Enter work start and end before adding a break.'
  }
  if (part.task && (!part.start || !part.end)) {
    errors[`${prefix}.task`] = 'A task can be saved only with a complete planned period.'
  }
}

export interface ValidationContext {
  workers: Map<ID, Worker>
  /** Every plan of the workspace (all campaigns), to find overlapping periods (A9). */
  plans: WorkPlan[]
  campaignId: ID
  /** Plan being edited; its assignments are replaced. */
  editingId: ID | null
}

/** Planned interval of a worker on `date` in the saved data, ignoring plans the save replaces. */
function savedIntervals(ctx: ValidationContext, draft: Draft, workerId: ID, date: ISODate, offset: number) {
  const out: { range: [number, number]; text: string }[] = []
  for (const plan of ctx.plans) {
    if (plan.date !== date || plan.id === ctx.editingId) continue
    // Plans of this campaign on target dates are replaced or merged; this worker's entries are replaced.
    if (plan.campaignId === ctx.campaignId && draft.dates.includes(date)) continue
    for (const a of plan.assignments) {
      const range = a.workerId === workerId ? interval(a, offset) : null
      if (range) out.push({ range, text: `${a.start}–${a.end} on ${dayMonth(date)}${plan.campaignId === ctx.campaignId ? '' : ' in another campaign'}` })
    }
  }
  return out
}

export function validateDraft(draft: Draft, ctx: ValidationContext): Errors {
  const errors: Errors = {}
  if (draft.dates.length === 0) errors.dates = 'Choose at least one date.'
  if (draft.areaKeys.length === 0) errors.areas = 'Choose at least one work area.'
  if (draft.workerIds.length === 0) errors.workers = 'Choose at least one worker.'

  const usesGroup = draft.workerIds.some((id) => !draft.custom[id])
  if (usesGroup && draft.areaKeys.length) validatePart({ ...draft.defaults, areaKey: groupArea(draft) }, 'group', errors, false, draft.areaKeys)

  for (const workerId of draft.workerIds) {
    const worker = ctx.workers.get(workerId)
    const name = workerName(workerId, ctx.workers)
    if (worker && !worker.active) {
      errors[`worker.${workerId}`] = `${name} is inactive. Remove them from the plan, or reactivate them in Workers first.`
      continue
    }
    const parts = partsOf(draft, workerId)
    if (draft.custom[workerId] && draft.areaKeys.length) {
      parts.forEach((p, i) => validatePart(p, `w.${workerId}.${i}`, errors, parts.length > 1, draft.areaKeys))
    }
    const ranges = parts.map((p) => interval({ start: p.start || null, end: p.end || null })).filter((r) => r !== null)
    const clash = ranges.some((r, i) => ranges.some((o, j) => j > i && overlaps(r, o)))
    if (clash) {
      errors[`worker.${workerId}`] = `${name} has overlapping periods in this plan. Change the hours so they don't overlap.`
      continue
    }
    for (const date of draft.dates) {
      const others = [
        ...savedIntervals(ctx, draft, workerId, date, 0),
        ...(draft.dates.includes(addDays(date, -1)) ? [] : savedIntervals(ctx, draft, workerId, addDays(date, -1), -1)),
        ...(draft.dates.includes(addDays(date, 1)) ? [] : savedIntervals(ctx, draft, workerId, addDays(date, 1), 1)),
        // Two target dates in a row: the same proposal repeats the next day.
        ...(draft.dates.includes(addDays(date, 1))
          ? ranges.map((r) => ({ range: [r[0] + 1440, r[1] + 1440] as [number, number], text: `the same plan on ${dayMonth(addDays(date, 1))}` }))
          : []),
      ]
      const hit = others.find((o) => ranges.some((r) => overlaps(r, o.range)))
      if (hit) {
        errors[`worker.${workerId}`] = `${name} is already planned ${hit.text}. A worker can't be in two overlapping periods.`
        break
      }
    }
  }
  return errors
}
