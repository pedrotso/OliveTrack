import { useState } from 'react'
import { CalendarPlus, ClipboardList, ListChecks, UserPlus } from 'lucide-react'
import ScreenTitle from '../../../components/shell/ScreenTitle'
import ActionDock from '../../../components/shell/ActionDock'
import { useCurrentCampaign } from '../../../components/shell/currentCampaignContext'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { ListRow } from '../../../components/ui/ListRow'
import { LoadingState } from '../../../components/ui/LoadingState'
import { usePermission, useSession } from '../../../data/session'
import { formatDate } from '../../../lib/format'
import { AttendanceRow } from '../components/AttendanceRow'
import { CampaignNotice } from '../components/CampaignNotice'
import { workBlockReason } from '../lib/campaignState'
import { workerMeta } from '../lib/describe'
import { businessToday, formatWeekdayDate } from '../lib/time'
import { useAttendanceDecisions } from '../lib/useAttendanceDecisions'
import { useWorkDay } from '../lib/useWorkDay'

/** Home screen: today's attendance still to confirm, and the way into actual work (UC-10, USA-02). */
export default function TodayPage() {
  const { workspace } = useSession()
  const today = businessToday(workspace.timezone)
  const { campaign } = useCurrentCampaign()
  const canPlan = usePermission('plans.edit')
  const day = useWorkDay(today)
  const decisions = useAttendanceDecisions(today, day.campaigns)
  const [confirmAll, setConfirmAll] = useState(false)

  const title = <ScreenTitle context={formatWeekdayDate(today)} title="Today" />

  if (day.isLoading)
    return (
      <>
        {title}
        <LoadingState label="Loading today's attendance…" />
      </>
    )
  if (day.isError)
    return (
      <>
        {title}
        <ErrorState title="Couldn't load today's attendance" action={<Button variant="secondary" onClick={day.refetch}>Try again</Button>}>
          Your entries on this phone are safe.
        </ErrorState>
      </>
    )

  const { canRecord } = decisions
  const statuses = day.rows.map((row) => decisions.statusOf(row))
  const expected = day.rows.length
  const confirmed = statuses.filter((s) => s !== 'awaiting').length
  const present = statuses.filter((s) => s === 'present').length
  const absent = statuses.filter((s) => s === 'absent').length
  const awaitingRows = day.rows.filter((row) => decisions.statusOf(row) === 'awaiting')
  // Rows decided during this visit stay in place, so a mis-tap can be fixed straight away.
  const toConfirm = day.rows.filter((row) => row.status === 'awaiting' || row.worker.id in decisions.decidedHere)
  const blocked = workBlockReason(campaign, today)

  return (
    <>
      {title}

      {expected === 0 ? (
        <EmptyState
          icon={CalendarPlus}
          title={`No plan for ${formatDate(today).slice(0, 5)}`}
          action={
            canRecord ? (
              <ButtonLink to="/app/work/attendance" variant="secondary" icon={UserPlus}>
                Add workers
              </ButtonLink>
            ) : undefined
          }
        >
          {canRecord
            ? 'Nobody is expected today. Add the workers who came and record the day directly, without a plan.'
            : 'Nobody is expected today.'}
        </EmptyState>
      ) : (
        <>
          <Card className="flex flex-col gap-2 px-3.5 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-bold">Attendance confirmed</span>
              <span className="font-display text-[26px] leading-tight font-bold tabular">
                {confirmed} / {expected}
              </span>
            </div>
            <div aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-olival-100">
              <div className="h-full rounded-full bg-olival-600" style={{ width: `${expected ? (confirmed / expected) * 100 : 0}%` }} />
            </div>
            <p className="text-caption text-muted">
              {present} present · {absent} absent · {awaitingRows.length} to confirm
              {!day.hasPlan && ' · no plan for today'}
            </p>
          </Card>

          {toConfirm.length > 0 ? (
            <section aria-labelledby="to-confirm" className="flex flex-col gap-2.5">
              <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
                <h2 id="to-confirm" className="font-display text-[19px] font-bold">
                  Still to confirm ({awaitingRows.length})
                </h2>
                {canRecord && awaitingRows.length > 1 && (
                  <Button variant="tertiary" size="sm" onClick={() => setConfirmAll(true)}>
                    All present
                  </Button>
                )}
              </div>
              {!canRecord && <InlineAlert tone="info">You can see attendance but not record it. Ask the owner for permission to record work.</InlineAlert>}
              <ul className="flex flex-col gap-2.5">
                {toConfirm.map((row) => (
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
            </section>
          ) : (
            <InlineAlert tone="ok" title="Everyone expected today has a decision">
              Change a decision on the attendance list.
            </InlineAlert>
          )}
        </>
      )}

      <Card flush>
        <ul className="divide-y divide-line">
          <li>
            <ListRow
              to="/app/work/attendance"
              leading={<ListChecks aria-hidden="true" className="size-6 text-olival-600" />}
              title="Attendance list"
              meta="Everyone expected today, search and change decisions"
            />
          </li>
          <li>
            <ListRow
              to="/app/work/summary"
              leading={<ClipboardList aria-hidden="true" className="size-6 text-olival-600" />}
              title="Daily summary"
              meta="Hours worked, missing tasks and hours"
            />
          </li>
          {canPlan && expected === 0 && (
            <li>
              <ListRow
                to={`/app/plans/new?date=${today}`}
                leading={<CalendarPlus aria-hidden="true" className="size-6 text-olival-600" />}
                title="Plan this day"
                meta="Who works where. A plan is not actual work."
              />
            </li>
          )}
        </ul>
      </Card>

      {canRecord && <CampaignNotice campaign={campaign} date={today} />}

      {canRecord && (
        <ActionDock>
          {blocked ? (
            <Button size="lg" block disabled>
              Record actual work
            </Button>
          ) : (
            <ButtonLink to="/app/work/actual" size="lg" block>
              Record actual work
            </ButtonLink>
          )}
        </ActionDock>
      )}

      {decisions.sheet}
      <ConfirmSheet
        open={confirmAll}
        title={`Mark ${awaitingRows.length} workers present?`}
        consequence={`Everyone still to confirm for ${formatWeekdayDate(today)} is marked present. Their hours are not recorded yet. You can still change each one on this screen.`}
        confirmLabel="Yes, mark all present"
        cancelLabel="Keep as they are"
        busy={decisions.busy}
        onConfirm={async () => {
          await decisions.markAllPresent(awaitingRows)
          setConfirmAll(false)
        }}
        onCancel={() => setConfirmAll(false)}
      />
    </>
  )
}
