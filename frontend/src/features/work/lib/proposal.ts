// Group entry of actual work (UC-10 steps 5–9): a draft with group values and individual adjustments,
// turned into proposed periods per worker and validated before the explicit confirmation.
import type { ClockTime, ID, ISODate, ISODateTime, TaskType, WorkArea, WorkBreak, WorkPeriod } from '../../../mocks/types'
import type { DayWorker } from './useWorkDay'
import { formatRange, instantAfter, instantAt, epoch } from './time'
import { intervalOf, isComplete, overlapProblems, overlaps, parseAreaKey, workedMinutes, type AreaLookup } from './workModel'

export interface BreakDraft {
  start: ClockTime | ''
  end: ClockTime | ''
}

export interface SecondAreaDraft {
  areaKey: string
  task: TaskType | ''
  start: ClockTime | ''
  end: ClockTime | ''
}

/** Values for one worker that differ from the group (UC-10 A4–A7). */
export interface Adjustment {
  start: ClockTime | ''
  end: ClockTime | ''
  task: TaskType | ''
  extraBreak: BreakDraft | null
  second: SecondAreaDraft | null
}

export type Step = 1 | 2 | 3 | 4

export interface WorkDraft {
  step: Step
  selected: ID[]
  areaKey: string
  task: TaskType | ''
  start: ClockTime | ''
  end: ClockTime | ''
  groupBreak: BreakDraft | null
  adjustments: Record<ID, Adjustment>
  /** Ids given to new periods on the first confirmation attempt, so a retry never duplicates them. */
  ids: Record<string, ID>
}

export const draftKey = (workspaceId: ID, date: ISODate) => `olivetrack.workDraft.${workspaceId}.${date}`

export function readDraft(key: string): WorkDraft | null {
  try {
    const raw = sessionStorage.getItem(key)
    return raw ? (JSON.parse(raw) as WorkDraft) : null
  } catch {
    return null
  }
}

export function writeDraft(key: string, draft: WorkDraft | null) {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft))
    else sessionStorage.removeItem(key)
  } catch {
    // Storage blocked: the draft still lives in the screen's state.
  }
}

function mostCommon<T>(values: T[], key: (v: T) => string = String): T | undefined {
  const counts = new Map<string, { value: T; n: number }>()
  for (const v of values) {
    const k = key(v)
    counts.set(k, { value: v, n: (counts.get(k)?.n ?? 0) + 1 })
  }
  return [...counts.values()].sort((a, b) => b.n - a.n)[0]?.value
}

/** Present workers without a complete period on the date: the default selection. */
export function defaultSelection(rows: DayWorker[], statusOf: (row: DayWorker) => string): ID[] {
  return rows.filter((row) => statusOf(row) === 'present' && !row.periods.some(isComplete)).map((row) => row.worker.id)
}

/** Fresh draft with values proposed from the plan (never accepted without review, UC-10 step 6). */
export function initialDraft(rows: DayWorker[], selected: ID[], areaKeys: string[]): WorkDraft {
  const planned = rows.filter((r) => selected.includes(r.worker.id)).flatMap((r) => r.planned)
  const area = mostCommon(planned.map((a) => `${a.area.propertyId}|${a.area.parcelId ?? '*'}`).filter((k) => areaKeys.includes(k)))
  const inArea = planned.filter((a) => `${a.area.propertyId}|${a.area.parcelId ?? '*'}` === area)
  const tasks = [...new Set(inArea.map((a) => a.task))]
  const hours = mostCommon(inArea.filter((a) => a.start && a.end), (a) => `${a.start}-${a.end}`)
  return {
    step: 1,
    selected,
    areaKey: area ?? (areaKeys.length === 1 ? areaKeys[0] : ''),
    task: tasks.length === 1 && tasks[0] ? tasks[0] : '',
    start: hours?.start ?? '',
    end: hours?.end ?? '',
    groupBreak: null,
    adjustments: {},
    ids: {},
  }
}

export interface ProposedPeriod {
  key: string
  area: WorkArea | null
  task: TaskType | null
  start: ISODateTime | null
  end: ISODateTime | null
  breaks: WorkBreak[]
  /** An open period (end missing) of the same worker, date and campaign that this entry completes. */
  replaces: WorkPeriod | null
}

export interface WorkerProposal {
  row: DayWorker
  adjusted: boolean
  periods: ProposedPeriod[]
  /** Problems that block confirmation. */
  errors: string[]
  /** Incomplete details that are saved as incomplete (task or end missing). */
  warnings: string[]
  /** Worked minutes of the complete periods; null when none is complete. */
  minutes: number | null
}

interface Context {
  date: ISODate
  campaignId: ID
  timeZone: string
  lookup: AreaLookup
  allPeriods: WorkPeriod[]
}

/** Checks a time pair; returns the message to show, or null. */
export function timePairProblem(start: string, end: string, what: string): string | null {
  if (!start) return `Enter the ${what} start time.`
  if (end && end === start) return `The ${what} must end after it starts.`
  return null
}

function breakProblem(b: BreakDraft, label: string): string | null {
  if (!b.start || !b.end) return `Enter the start and end of the ${label}.`
  if (b.start === b.end) return `The ${label} must end after it starts.`
  return null
}

export function proposeFor(row: DayWorker, draft: WorkDraft, ctx: Context): WorkerProposal {
  const adj = draft.adjustments[row.worker.id]
  const errors: string[] = []
  const warnings: string[] = []
  const open = row.periods.filter((p) => p.end === null && p.campaignId === ctx.campaignId)

  const specs: { key: string; areaKey: string; task: TaskType | ''; start: string; end: string; label: string }[] = [
    { key: `${row.worker.id}:0`, areaKey: draft.areaKey, task: adj ? adj.task : draft.task, start: adj ? adj.start : draft.start, end: adj ? adj.end : draft.end, label: 'work' },
  ]
  if (adj?.second) specs.push({ key: `${row.worker.id}:1`, ...adj.second, label: 'second area' })

  const periods: ProposedPeriod[] = specs.map((s, i) => {
    const problem = timePairProblem(s.start, s.end, s.label === 'work' ? 'work' : 'second-area work')
    if (problem) errors.push(problem)
    const area = parseAreaKey(s.areaKey)
    if (!area) errors.push(s.label === 'work' ? 'Choose the area.' : 'Choose the area of the second period.')
    if (!s.task) warnings.push(`Task missing${specs.length > 1 ? ` (${s.label === 'work' ? 'first' : 'second'} area)` : ''}: saved as incomplete, hours not counted.`)
    if (s.start && !s.end) warnings.push('End time missing: saved as incomplete, hours not counted.')
    const start = s.start ? instantAt(ctx.date, s.start, ctx.timeZone) : null
    const end = s.start && s.end && s.end !== s.start ? instantAfter(ctx.date, s.start, s.end, ctx.timeZone) : null
    return { key: s.key, area, task: s.task || null, start, end, breaks: [], replaces: open[i] ?? null }
  })

  // Breaks: the group break, then the worker's extra break. Each one belongs to the period it falls in.
  const breaks: { draft: BreakDraft; label: string }[] = []
  if (draft.groupBreak) breaks.push({ draft: draft.groupBreak, label: 'group break' })
  if (adj?.extraBreak) breaks.push({ draft: adj.extraBreak, label: 'extra break' })
  const placed: WorkBreak[] = []
  for (const b of breaks) {
    const problem = breakProblem(b.draft, b.label)
    if (problem) {
      errors.push(problem)
      continue
    }
    const host = periods.find((p) => {
      if (!p.start) return false
      const startTime = specs[periods.indexOf(p)].start
      const bs = instantAfter(ctx.date, startTime, b.draft.start, ctx.timeZone)
      const be = instantAfter(ctx.date, startTime, b.draft.end, ctx.timeZone)
      if (epoch(be) <= epoch(bs)) return false
      return epoch(bs) >= epoch(p.start) && (p.end === null || epoch(be) <= epoch(p.end))
    })
    if (!host || !host.start) {
      errors.push(`The ${b.label} ${b.draft.start}–${b.draft.end} is outside this worker's hours.`)
      continue
    }
    const startTime = specs[periods.indexOf(host)].start
    const wb = { start: instantAfter(ctx.date, startTime, b.draft.start, ctx.timeZone), end: instantAfter(ctx.date, startTime, b.draft.end, ctx.timeZone) }
    if (placed.some((other) => overlaps(intervalOf(other.start, other.end), intervalOf(wb.start, wb.end)))) {
      errors.push(`The ${b.label} overlaps another break.`)
      continue
    }
    placed.push(wb)
    host.breaks.push(wb)
  }

  // Overlaps with this worker's other periods, in every area, campaign and adjacent date (FR-033).
  const replacedIds = new Set(periods.map((p) => p.replaces?.id).filter(Boolean))
  const others = ctx.allPeriods.filter((p) => p.workerId === row.worker.id && !replacedIds.has(p.id))
  const timed = periods.filter((p): p is ProposedPeriod & { start: ISODateTime } => p.start !== null)
  errors.push(...overlapProblems(timed, others, ctx.lookup, ctx.timeZone))

  const counted = periods
    .filter((p) => p.start && p.end && p.task)
    .map((p) => workedMinutes({ start: p.start!, end: p.end, breaks: p.breaks }) ?? 0)
  return {
    row,
    adjusted: Boolean(adj),
    periods,
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)],
    minutes: counted.length ? counted.reduce((a, b) => a + b, 0) : null,
  }
}

/** Group values check for step 2, by field. */
export function groupProblems(draft: WorkDraft, date: ISODate, timeZone: string): Partial<Record<'area' | 'start' | 'end' | 'break', string>> {
  const out: Partial<Record<'area' | 'start' | 'end' | 'break', string>> = {}
  if (!draft.areaKey) out.area = 'Choose the area where they worked.'
  if (!draft.start) out.start = 'Enter the start time.'
  else if (draft.end && draft.end === draft.start) out.end = 'The end must be after the start.'
  const b = draft.groupBreak
  if (b) {
    const problem = breakProblem(b, 'break')
    if (problem) out.break = problem
    else if (draft.start) {
      const ps = instantAt(date, draft.start, timeZone)
      const pe = draft.end && draft.end !== draft.start ? instantAfter(date, draft.start, draft.end, timeZone) : null
      const bs = instantAfter(date, draft.start, b.start, timeZone)
      const be = instantAfter(date, draft.start, b.end, timeZone)
      if (epoch(be) <= epoch(bs) || epoch(bs) < epoch(ps) || (pe && epoch(be) > epoch(pe)))
        out.break = `The break must be inside the working hours (${formatRange(ps, pe, timeZone).replace(' – end missing', ' onwards')}).`
    }
  }
  return out
}
