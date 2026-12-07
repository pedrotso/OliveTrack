import type { ReactNode } from 'react'
import { AlertTriangle, ChevronDown, Coffee, MapPin, Moon, Pencil, UserX } from 'lucide-react'
import type { ISODate, PlanAssignment, WorkPlan } from '../../../mocks/types'
import { ButtonLink } from '../../../components/ui/Button'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { syncRecordBorder } from '../../../components/ui/syncStyles'
import { addDays, dayMonth } from '../lib/dates'
import {
  areaLabel,
  countAreas,
  countWorkers,
  crossesMidnight,
  groupByArea,
  plural,
  taskLabels,
  workerName,
  type PlanLine,
  type ReferenceMaps,
} from '../lib/planning'

/** Missing information: icon and text, never colour alone (UC-09 A2). */
export function Missing({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 font-bold text-warn">
      <AlertTriangle aria-hidden="true" className="size-[15px] shrink-0" />
      {children}
    </span>
  )
}

function Line({ line, date, refs }: { line: PlanLine; date: ISODate; refs: ReferenceMaps }) {
  const inactive = line.workerIds.filter((id) => refs.workers.get(id)?.active === false).length
  const night = crossesMidnight(line)
  const hoursMissing = line.start === null || line.end === null
  return (
    <details className="group border-t border-pedra first:border-t-0">
      <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-3 py-2 hover:bg-pedra [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
          {line.task ? <span>{taskLabels[line.task]}</span> : <Missing>Task missing</Missing>}
          <span className="text-muted">· {plural(line.workerIds.length, 'worker')}</span>
          <ChevronDown aria-hidden="true" className="size-4 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </span>
        <span className="ml-auto">
          {hoursMissing ? (
            <Missing>{line.start ? `Starts ${line.start} · end missing` : 'Hours missing'}</Missing>
          ) : (
            <span className="font-display text-[17px] font-semibold tabular">
              {line.start}–{line.end}
            </span>
          )}
        </span>
        {(night || line.breakMinutes !== null || inactive > 0) && (
          <span className="flex w-full flex-wrap gap-x-3 text-caption text-muted">
            {night && (
              <span className="inline-flex items-center gap-1">
                <Moon aria-hidden="true" className="size-[14px]" />
                Ends {line.end} on {dayMonth(addDays(date, 1))} · counts on {dayMonth(date)}
              </span>
            )}
            {line.breakMinutes !== null && (
              <span className="inline-flex items-center gap-1">
                <Coffee aria-hidden="true" className="size-[14px]" />
                {line.breakMinutes} min break
              </span>
            )}
            {inactive > 0 && (
              <span className="inline-flex items-center gap-1 font-bold text-warn">
                <UserX aria-hidden="true" className="size-[14px]" />
                {plural(inactive, 'inactive worker')}
              </span>
            )}
          </span>
        )}
      </summary>
      <ul className="flex flex-col gap-1 px-3 pb-2.5 text-small">
        {line.workerIds.map((id) => (
          <li key={id} className="flex flex-wrap items-center justify-between gap-x-2">
            <span>{workerName(id, refs.workers)}</span>
            {refs.workers.get(id)?.active === false && (
              <span className="inline-flex items-center gap-1 font-bold text-warn">
                <UserX aria-hidden="true" className="size-[15px]" />
                Inactive
              </span>
            )}
          </li>
        ))}
      </ul>
    </details>
  )
}

interface DayPlanProps {
  plan: WorkPlan
  /** Assignments after the property filter and the user's scope. */
  assignments: PlanAssignment[]
  refs: ReferenceMaps
  editTo?: string
}

/** One daily plan: sync state, warnings, then one card per work area (UC-09 main flow 6–8). */
export function DayPlan({ plan, assignments, refs, editTo }: DayPlanProps) {
  const inactive = [...new Set(assignments.map((a) => a.workerId))].filter((id) => refs.workers.get(id)?.active === false)
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-small text-muted">
          {plural(countWorkers(assignments), 'worker')} · {plural(countAreas(assignments), 'area')}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <SyncStamp state={plan.sync} />
          {editTo && (
            <ButtonLink to={editTo} variant="tertiary" size="sm" icon={Pencil}>
              Edit plan
            </ButtonLink>
          )}
        </div>
      </div>
      {plan.sync === 'review' && (
        <InlineAlert tone="err" title="Plan needs review">
          The server flagged a problem with this plan. Check it with the owner before relying on it.
        </InlineAlert>
      )}
      {inactive.length > 0 && (
        <InlineAlert tone="warn" title={`${plural(inactive.length, 'planned worker')} ${inactive.length === 1 ? 'is' : 'are'} inactive`}>
          {inactive.map((id) => workerName(id, refs.workers)).join(', ')}. The plan keeps them until someone changes it.
        </InlineAlert>
      )}
      {plan.notes && <p className="text-small">{plan.notes}</p>}
      {groupByArea(assignments).map((group) => (
        <article key={group.key} className={`overflow-hidden rounded-card border bg-surface ${plan.sync === 'accepted' ? 'border-line' : `border-2 ${syncRecordBorder[plan.sync]}`}`}>
          <header className="flex flex-wrap items-center justify-between gap-x-2 border-b border-line px-3 py-2.5">
            <h3 className="flex min-w-0 items-center gap-1.5 font-bold">
              <MapPin aria-hidden="true" className="size-[18px] shrink-0 text-olival-600" />
              <span className="min-w-0 break-words">{areaLabel(group.area, refs)}</span>
            </h3>
            <span className="text-caption text-muted">{plural(group.workerIds.size, 'worker')}</span>
          </header>
          {group.lines.map((line, i) => (
            <Line key={i} line={line} date={plan.date} refs={refs} />
          ))}
        </article>
      ))}
    </div>
  )
}
