import { useState, type ReactNode } from 'react'
import { AlertTriangle, Clock } from 'lucide-react'
import PageHeader from '../../../components/shell/PageHeader'
import ActionDock from '../../../components/shell/ActionDock'
import { useCurrentCampaign } from '../../../components/shell/currentCampaignContext'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { LoadingState } from '../../../components/ui/LoadingState'
import { RecordCard } from '../../../components/ui/RecordCard'
import { Segmented } from '../../../components/ui/Segmented'
import { Stat } from '../../../components/ui/Stat'
import { AttendanceTag } from '../../../components/ui/StatusTag'
import { usePermission, useSession } from '../../../data/session'
import type { WorkPeriod } from '../../../mocks/types'
import { WorkDateField } from '../components/WorkDateField'
import { workBlockReason } from '../lib/campaignState'
import { formatMinutes, formatRange, zonedParts } from '../lib/time'
import { useWorkDate } from '../lib/useWorkDate'
import { useWorkDay, type DayWorker } from '../lib/useWorkDay'
import { areaLabel, isComplete, taskLabels, workedMinutes, type AreaLookup } from '../lib/workModel'
import { formatDate } from '../../../lib/format'

type Filter = 'all' | 'attention'

function Flag({ children, icon: Icon = AlertTriangle }: { children: ReactNode; icon?: typeof AlertTriangle }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-lg border-2 border-warn bg-warn-bg px-1.5 text-caption font-bold text-warn">
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </span>
  )
}

/** What is missing for a worker on the date (USA-03(a)): never shown as zero hours. */
function missingFor(row: DayWorker): string[] {
  if (row.status === 'awaiting') return ['Awaiting attendance']
  if (row.status === 'absent') return []
  const out: string[] = []
  if (row.periods.length === 0) out.push('Hours missing')
  if (row.periods.some((p) => p.task === null)) out.push('Task missing')
  if (row.periods.some((p) => p.end === null)) out.push('Hours missing')
  return [...new Set(out)]
}

const workerMinutes = (row: DayWorker) => row.periods.filter(isComplete).reduce((sum, p) => sum + (workedMinutes(p) ?? 0), 0)

/** Per worker and for the day: attendance, actual periods by area, task and worked hours (UC-10, USA-03). */
export default function DailySummaryPage() {
  const { workspace } = useSession()
  const tz = workspace.timezone
  const { campaign } = useCurrentCampaign()
  const canRecord = usePermission('work.record')
  const { date, today, future, setDate, query } = useWorkDate()
  const day = useWorkDay(date)
  const [filter, setFilter] = useState<Filter>('all')

  const header = <PageHeader title="Daily summary" backTo="/app" />
  const dateField = <WorkDateField date={date} today={today} onChange={setDate} future={future} />
  if (day.isLoading)
    return (
      <>
        {header}
        {dateField}
        <LoadingState label="Loading the day…" />
      </>
    )
  if (day.isError)
    return (
      <>
        {header}
        {dateField}
        <ErrorState title="Couldn't load the day" action={<Button variant="secondary" onClick={day.refetch}>Try again</Button>}>
          Your entries on this phone are safe.
        </ErrorState>
      </>
    )

  const present = day.rows.filter((r) => r.status === 'present').length
  const total = day.rows.reduce((sum, r) => sum + workerMinutes(r), 0)
  const incomplete = day.rows.flatMap((r) => r.periods).filter((p) => !isComplete(p)).length
  const complete = day.rows.flatMap((r) => r.periods).filter(isComplete).length
  const attention = day.rows.filter((r) => missingFor(r).length > 0 || r.periods.some((p) => p.sync === 'review'))
  const shown = filter === 'all' ? day.rows : attention

  return (
    <>
      {header}
      {dateField}

      <div className="grid grid-cols-1 gap-2.5 min-[300px]:grid-cols-2">
        <Stat value={present} caption="people present" />
        <Stat value={complete > 0 ? formatMinutes(total) : null} caption={complete > 0 ? 'hours worked' : 'hours worked: no complete period yet'} />
      </div>
      <p className="text-small text-muted">
        Only complete periods count, with breaks taken off. Plans are not counted.
        {incomplete > 0 && ` ${incomplete} incomplete ${incomplete === 1 ? 'period is' : 'periods are'} left out until completed.`}
      </p>

      {day.rows.length === 0 ? (
        <EmptyState title={`Nothing recorded for ${formatDate(date)}`}>No plan, attendance or work for this date.</EmptyState>
      ) : (
        <>
          <Segmented<Filter>
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: `All (${day.rows.length})` },
              { value: 'attention', label: `Needs attention (${attention.length})` },
            ]}
          />
          {shown.length === 0 ? (
            <EmptyState title="Nothing needs attention">Every expected worker has a decision, and every period has a task and hours.</EmptyState>
          ) : (
            <ul className="flex flex-col gap-3" aria-label="Workers">
              {shown.map((row) => (
                <WorkerSummary key={row.worker.id} row={row} tz={tz} lookup={day.lookup} campaignNames={day.campaigns} currentId={campaign?.id} />
              ))}
            </ul>
          )}
        </>
      )}

      {canRecord && !future && !workBlockReason(campaign, date) && (
        <ActionDock>
          <ButtonLink to={`/app/work/actual${query}`} size="lg" block>
            Record actual work
          </ButtonLink>
        </ActionDock>
      )}
    </>
  )
}

interface WorkerSummaryProps {
  row: DayWorker
  tz: string
  lookup: AreaLookup
  campaignNames: Map<string, { name: string }>
  currentId: string | undefined
}

function WorkerSummary({ row, tz, lookup, campaignNames, currentId }: WorkerSummaryProps) {
  const missing = missingFor(row)
  const minutes = workerMinutes(row)
  return (
    <li className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="min-w-0 font-bold break-words">{row.worker.fullName}</h2>
        <AttendanceTag status={row.status} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-small">
        {row.periods.some(isComplete) && <span className="font-display text-[20px] font-bold tabular">{formatMinutes(minutes)}</span>}
        {missing.map((m) => (
          <Flag key={m} icon={m === 'Awaiting attendance' ? Clock : AlertTriangle}>
            {m}
          </Flag>
        ))}
        {row.status === 'present' && row.periods.length === 0 && <span className="text-muted">No work recorded yet.</span>}
      </div>
      {row.periods.map((p) => (
        <PeriodCard key={p.id} period={p} tz={tz} lookup={lookup} campaign={p.campaignId === currentId ? null : campaignNames.get(p.campaignId)?.name ?? 'Another campaign'} />
      ))}
    </li>
  )
}

function PeriodCard({ period: p, tz, lookup, campaign }: { period: WorkPeriod; tz: string; lookup: AreaLookup; campaign: string | null }) {
  const minutes = isComplete(p) ? workedMinutes(p) : null
  const crosses = p.end && zonedParts(p.start, tz).date !== zonedParts(p.end, tz).date
  return (
    <RecordCard
      sync={p.sync}
      to={`/app/work/corrections/${p.id}`}
      footer={
        minutes !== null ? (
          <span className="font-display text-[18px] font-bold tabular">{formatMinutes(minutes)}</span>
        ) : (
          <span className="text-small text-muted">Not counted</span>
        )
      }
    >
      <div className="flex flex-col gap-0.5 text-small">
        <p className="font-bold">{areaLabel(p.area, lookup)}</p>
        {campaign && <p className="text-muted">{campaign}</p>}
        <p className="flex flex-wrap items-center gap-1.5">
          {p.task ? taskLabels[p.task] : <Flag>Task missing</Flag>}
          <span aria-hidden="true">·</span>
          <span className="tabular">{formatRange(p.start, p.end, tz).replace(' – end missing', '')}</span>
          {!p.end && <Flag>Hours missing</Flag>}
        </p>
        {crosses && <p className="text-muted">Crosses midnight · working date {formatDate(p.date)}</p>}
        {p.breaks.length > 0 && <p className="text-muted">{p.breaks.length === 1 ? 'Break' : 'Breaks'} {p.breaks.map((b) => formatRange(b.start, b.end, tz)).join(', ')} (not counted)</p>}
        {p.correctionReason && <p className="text-muted">Corrected: {p.correctionReason}</p>}
        {p.sync === 'review' && <p className="font-bold text-err">Needs review: open to see what to do.</p>}
        <p className="font-bold text-olival-600 underline decoration-2 underline-offset-4">{isComplete(p) ? 'Correct' : 'Complete'}</p>
      </div>
    </RecordCard>
  )
}
