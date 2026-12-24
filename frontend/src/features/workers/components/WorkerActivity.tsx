import { useMemo, useState } from 'react'
import { CalendarX, CloudOff, Info } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { DateInput } from '../../../components/ui/DateInput'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { LoadingState } from '../../../components/ui/LoadingState'
import { Select } from '../../../components/ui/Select'
import { Stat } from '../../../components/ui/Stat'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { useList } from '../../../data/hooks'
import { useSession } from '../../../data/session'
import { formatDate, formatTime, zonedParts } from '../../../lib/format'
import type { ID, WorkArea, WorkPeriod, Worker } from '../../../mocks/types'
import { breakMinutes, computeActivity, countedMinutes, inScope, type IncompleteEntry } from '../lib/activity'
import { formatMinutes, taskLabels } from '../lib/workerText'

const weekday = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })

const incompleteText: Record<IncompleteEntry['reason'], string> = {
  task: 'Task missing',
  open: 'Still open: no end time yet',
  noPeriod: 'Marked present, no work period recorded',
}

/** Activity in the profile (UC-07 A9, FR-023(c–e)): actual days and hours only; plans never count. */
export function WorkerActivity({ worker }: { worker: Worker }) {
  const { user, online, workspace } = useSession()
  const periods = useList('workPeriods')
  const attendance = useList('attendance')
  const campaigns = useList('campaigns')
  const properties = useList('properties')
  const parcels = useList('parcels')
  const [campaignId, setCampaignId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const ownPeriods = useMemo(() => (periods.data ?? []).filter((p) => p.workerId === worker.id), [periods.data, worker.id])
  const scopedCampaigns = [...new Set(ownPeriods.filter((p) => inScope(p, user.propertyScope)).map((p) => p.campaignId))]
  const activity = useMemo(
    () => computeActivity(ownPeriods, attendance.data ?? [], { workerId: worker.id, campaignId: campaignId || null, from, to, scope: user.propertyScope }),
    [ownPeriods, attendance.data, worker.id, campaignId, from, to, user.propertyScope],
  )

  const campaignName = (id: ID) => campaigns.data?.find((c) => c.id === id)?.name ?? 'Campaign not on this phone'
  const areaName = (area: WorkArea) => {
    const property = properties.data?.find((p) => p.id === area.propertyId)?.name ?? 'Property not on this phone'
    if (!area.parcelId) return `${property} · whole property`
    return `${property} · ${parcels.data?.find((p) => p.id === area.parcelId)?.name ?? 'parcel'}`
  }
  const campaignOptions = [
    { value: '', label: 'All campaigns' },
    ...scopedCampaigns.map((id) => ({ value: id, label: campaignName(id) })),
  ]
  const filtered = Boolean(campaignId || from || to)
  const rangeError = from && to && from > to ? 'The end date is before the start date.' : null

  return (
    <section aria-labelledby="activity-title" className="flex flex-col gap-3">
      <div>
        <h2 id="activity-title" className="font-display text-section font-bold">
          Activity
        </h2>
        <p className="text-small text-muted">Days and hours actually worked, breaks excluded. Plans don't count.</p>
      </div>

      {periods.isPending || attendance.isPending ? (
        <LoadingState label="Loading activity…" rows={2} />
      ) : periods.isError || attendance.isError ? (
        <ErrorState
          title="Couldn't load activity"
          headingLevel="h3"
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void periods.refetch()
                void attendance.refetch()
              }}
            >
              Try again
            </Button>
          }
        >
          {online ? 'Work records are not available right now.' : 'Work records for this worker are not stored on this phone. That does not mean there are none.'}
        </ErrorState>
      ) : (
        <>
          {user.propertyScope !== 'all' && (
            <InlineAlert tone="info" icon={Info}>
              Only work on the properties you can access is shown.
            </InlineAlert>
          )}
          {!online && (
            <InlineAlert tone="info" icon={CloudOff}>
              Offline: showing the work stored on this phone. Records made on other phones may be missing.
            </InlineAlert>
          )}

          <div className="grid grid-cols-1 gap-3 min-[340px]:grid-cols-2">
            <Field label="Campaign" className="min-[340px]:col-span-2">
              <Select options={campaignOptions} value={campaignId} onChange={setCampaignId} />
            </Field>
            <Field label="From">
              <DateInput value={from} onChange={setFrom} max={to || undefined} />
            </Field>
            <Field label="To" error={rangeError}>
              <DateInput value={to} onChange={setTo} min={from || undefined} />
            </Field>
          </div>
          {filtered && (
            <Button
              variant="tertiary"
              size="sm"
              className="self-start"
              onClick={() => {
                setCampaignId('')
                setFrom('')
                setTo('')
              }}
            >
              Clear filters
            </Button>
          )}

          {activity.days.length === 0 && activity.incomplete.length === 0 ? (
            <EmptyState title={filtered ? 'No work in this selection' : 'No work recorded yet'} icon={CalendarX} headingLevel="h3">
              {filtered ? 'Try another campaign or dates.' : 'Days appear here once attendance and actual work are recorded. Plans are not shown.'}
            </EmptyState>
          ) : (
            <>
              {activity.days.length > 0 ? (
                <div className="grid grid-cols-2 gap-3">
                  <Stat value={activity.days.length} caption={activity.days.length === 1 ? 'day worked' : 'days worked'} />
                  <Stat value={formatMinutes(activity.totalMinutes)} caption="hours counted" />
                </div>
              ) : (
                <InlineAlert tone="warn" title="Hours not yet known">
                  No complete work period in this selection yet. See the incomplete entries below.
                </InlineAlert>
              )}
              {activity.pendingCount > 0 && (
                <p className="text-small text-muted">
                  Includes {activity.pendingCount} {activity.pendingCount === 1 ? 'period' : 'periods'} not yet accepted. Totals may change.
                </p>
              )}
              {activity.incomplete.length > 0 && activity.days.length > 0 && (
                <p className="text-small text-muted">
                  {activity.incomplete.length} incomplete {activity.incomplete.length === 1 ? 'entry is' : 'entries are'} not counted.
                </p>
              )}

              {!campaignId && activity.perCampaign.length > 1 && (
                <Card flush>
                  <h3 className="border-b border-line px-3 py-2 text-small font-bold">By campaign</h3>
                  <ul className="divide-y divide-line">
                    {activity.perCampaign.map((c) => (
                      <li key={c.campaignId} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2.5">
                        <span className="min-w-0 font-bold break-words">{campaignName(c.campaignId)}</span>
                        <span className="text-small text-muted">
                          {c.days} {c.days === 1 ? 'day' : 'days'} · {formatMinutes(c.minutes)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}

              {activity.days.length > 0 && (
                <ul className="flex flex-col gap-2.5" aria-label="Days worked">
                  {activity.days.map((day) => (
                    <li key={day.date}>
                      <Card flush>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-line bg-pedra px-3 py-2">
                          <h3 className="font-bold">
                            {weekday(day.date)} {formatDate(day.date)}
                          </h3>
                          <span className="font-display text-body font-bold tabular">{formatMinutes(day.minutes)}</span>
                        </div>
                        <ul className="divide-y divide-line">
                          {day.periods.map((p) => (
                            <PeriodLine key={p.id} period={p} areaName={areaName(p.area)} campaign={campaignId ? null : campaignName(p.campaignId)} />
                          ))}
                        </ul>
                      </Card>
                    </li>
                  ))}
                </ul>
              )}

              {activity.incomplete.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h3 className="font-bold">Incomplete (not counted)</h3>
                  <Card flush>
                    <ul className="divide-y divide-line">
                      {activity.incomplete.map((entry, i) => (
                        <li key={entry.period?.id ?? `${entry.date}-${i}`} className="flex flex-col gap-1 px-3 py-2.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                            <span className="font-bold">
                              {weekday(entry.date)} {formatDate(entry.date)}
                            </span>
                            <span className="text-small font-bold text-warn">{incompleteText[entry.reason]}</span>
                          </div>
                          {entry.period && (
                            <>
                              <span className="text-small text-muted">
                                {formatTime(entry.period.start, workspace.timezone)}–{entry.period.end ? formatTime(entry.period.end, workspace.timezone) : 'not ended'} ·{' '}
                                {entry.period.task ? taskLabels[entry.period.task] : 'No task'} · {areaName(entry.period.area)}
                              </span>
                              {entry.period.sync !== 'accepted' && <SyncStamp state={entry.period.sync} className="self-start" />}
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  </Card>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}

function PeriodLine({ period, areaName, campaign }: { period: WorkPeriod; areaName: string; campaign: string | null }) {
  const { timezone } = useSession().workspace
  const breaks = breakMinutes(period)
  const nextDay = period.end && zonedParts(period.end, timezone).date !== zonedParts(period.start, timezone).date
  return (
    <li className="flex flex-col gap-1 px-3 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-bold">
          <span className="font-display tabular">
            {formatTime(period.start, timezone)}–{formatTime(period.end, timezone)}
          </span>
          {nextDay && <span className="text-small font-normal text-muted"> (next day)</span>} · {period.task && taskLabels[period.task]}
        </span>
        <span className="text-small text-muted">{formatMinutes(countedMinutes(period))}</span>
      </div>
      <span className="text-small text-muted break-words">
        {areaName}
        {breaks > 0 ? ` · break ${formatMinutes(breaks)}` : ' · no break'}
        {campaign && ` · ${campaign}`}
      </span>
      {period.correctionReason && <span className="text-small text-muted break-words">Corrected: {period.correctionReason}</span>}
      {period.sync !== 'accepted' && <SyncStamp state={period.sync} className="self-start" />}
    </li>
  )
}
