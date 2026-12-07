import { useState } from 'react'
import { UserPlus } from 'lucide-react'
import PageHeader from '../../../components/shell/PageHeader'
import ActionDock from '../../../components/shell/ActionDock'
import { useCurrentCampaign } from '../../../components/shell/currentCampaignContext'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { LoadingState } from '../../../components/ui/LoadingState'
import { SearchInput } from '../../../components/ui/SearchInput'
import { Segmented } from '../../../components/ui/Segmented'
import { useSession } from '../../../data/session'
import type { AttendanceStatus } from '../../../mocks/types'
import { AddWorkerSheet } from '../components/AddWorkerSheet'
import { AttendanceRow } from '../components/AttendanceRow'
import { workBlockReason } from '../lib/campaignState'
import { WorkDateField } from '../components/WorkDateField'
import { matchesName, workerMeta } from '../lib/describe'
import { useAttendanceDecisions } from '../lib/useAttendanceDecisions'
import { useWorkDate } from '../lib/useWorkDate'
import { useWorkDay, type DayWorker } from '../lib/useWorkDay'

type Filter = 'all' | AttendanceStatus

/** Full attendance list for any date up to today: search, filter, add an unplanned worker, change a decision (UC-10, UC-11 A2). */
export default function AttendancePage() {
  const { workspace } = useSession()
  const { campaign } = useCurrentCampaign()
  const { date, today, future, setDate, query: dateQuery } = useWorkDate()
  const day = useWorkDay(date)
  const decisions = useAttendanceDecisions(date, day.campaigns)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [adding, setAdding] = useState(false)

  const header = <PageHeader title="Attendance" backTo="/app" />
  const dateField = <WorkDateField date={date} today={today} onChange={setDate} future={future} />

  if (day.isLoading)
    return (
      <>
        {header}
        {dateField}
        <LoadingState label="Loading attendance…" />
      </>
    )
  if (day.isError)
    return (
      <>
        {header}
        {dateField}
        <ErrorState title="Couldn't load attendance" action={<Button variant="secondary" onClick={day.refetch}>Try again</Button>}>
          Your entries on this phone are safe.
        </ErrorState>
      </>
    )

  const { canRecord } = decisions
  const count = (status: AttendanceStatus) => day.rows.filter((row) => decisions.statusOf(row) === status).length
  const shown = day.rows.filter(
    (row) => (filter === 'all' || decisions.statusOf(row) === filter) && matchesName(row.worker.fullName, search),
  )
  const canWork = canRecord && !future && !workBlockReason(campaign, date)

  function addWorker(worker: DayWorker['worker']) {
    setAdding(false)
    void decisions.decide({ worker, attendance: null, status: 'awaiting', planned: [], periods: [] }, 'present')
  }

  return (
    <>
      {header}
      {dateField}

      {future ? null : (
        <>
          <p className="text-small text-muted">
            {day.rows.length} expected · {count('present')} present · {count('absent')} absent · {count('awaiting')} to confirm
          </p>
          {!canRecord && (
            <InlineAlert tone="info">You can see attendance but not record it. Ask the owner for permission to record work.</InlineAlert>
          )}
          {canRecord && !decisions.canCorrect && (
            <InlineAlert tone="info">You can record new decisions. Changing a saved decision needs permission to correct work.</InlineAlert>
          )}

          {day.rows.length > 0 && (
            <>
              <SearchInput label="Search workers" value={search} onChange={setSearch} placeholder="Search by name" />
              <Segmented<Filter>
                label="Show"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'awaiting', label: 'To confirm' },
                  { value: 'present', label: 'Present' },
                  { value: 'absent', label: 'Absent' },
                ]}
              />
            </>
          )}

          {day.rows.length === 0 ? (
            <EmptyState title="Nobody is expected on this date">
              {canRecord ? 'Add the workers who came. A plan is not needed.' : 'No plan and no attendance for this date.'}
            </EmptyState>
          ) : shown.length === 0 ? (
            <EmptyState title="No worker matches">Clear the search or choose another filter.</EmptyState>
          ) : (
            <ul className="flex flex-col gap-2.5" aria-label="Workers">
              {shown.map((row) => (
                <AttendanceRow
                  key={row.worker.id}
                  row={row}
                  status={decisions.statusOf(row)}
                  meta={workerMeta(row, day.lookup, workspace.timezone)}
                  rule={decisions.ruleFor(row)}
                  onDecide={(status) => void decisions.decide(row, status)}
                />
              ))}
            </ul>
          )}

          {canRecord && (
            <Button variant="secondary" icon={UserPlus} block onClick={() => setAdding(true)}>
              Add a worker
            </Button>
          )}
        </>
      )}

      {canWork && (
        <ActionDock>
          <ButtonLink to={`/app/work/actual${dateQuery}`} size="lg" block>
            Record actual work
          </ButtonLink>
        </ActionDock>
      )}

      {decisions.sheet}
      <AddWorkerSheet open={adding} onClose={() => setAdding(false)} workers={day.others} date={date} onPick={addWorker} />
    </>
  )
}
