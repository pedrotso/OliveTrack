import type { PlanAssignment } from '../../../mocks/types'
import type { DayWorker } from './useWorkDay'
import { areaShort, isComplete, taskLabels, type AreaLookup } from './workModel'
import { formatRange } from './time'

function planPart(a: PlanAssignment, lookup: AreaLookup): string {
  const hours = a.start && a.end ? `${a.start}–${a.end}` : a.task ? taskLabels[a.task].toLowerCase() : 'hours not planned'
  return `${areaShort(a.area, lookup)} · ${hours}`
}

/** 'Planned · El Pozo · 08:00–16:30', 'Not planned', or what is already recorded. Plans are labelled as plans (USA-03). */
export function workerMeta(row: DayWorker, lookup: AreaLookup, timeZone: string): string {
  const parts: string[] = []
  if (row.planned.length > 0) parts.push(`Planned · ${row.planned.map((a) => planPart(a, lookup)).join(' + ')}`)
  else parts.push('Not planned')
  if (row.periods.length > 0) {
    const complete = row.periods.filter(isComplete)
    const open = row.periods.filter((p) => !p.end)
    if (complete.length > 0) parts.push(`Work recorded ${complete.map((p) => formatRange(p.start, p.end, timeZone)).join(', ')}`)
    if (open.length > 0) parts.push(`Started ${open.map((p) => formatRange(p.start, null, timeZone).split(' ')[0]).join(', ')}, end missing`)
    else if (complete.length < row.periods.length) parts.push('Task missing')
  }
  return parts.join(' · ')
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

/** Accent-insensitive name search: 'jose' finds 'José'. */
export const matchesName = (name: string, query: string) => fold(name).includes(fold(query))
