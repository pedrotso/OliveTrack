import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, CalendarPlus, Copy, Plus } from 'lucide-react'
import type { ISODate, PlanAssignment, WorkPlan } from '../../../mocks/types'
import { useList } from '../../../data/hooks'
import { useSession, usePermission } from '../../../data/session'
import { formatDate } from '../../../lib/format'
import ActionDock from '../../../components/shell/ActionDock'
import ScreenTitle from '../../../components/shell/ScreenTitle'
import { useCurrentCampaign } from '../../../components/shell/currentCampaignContext'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { ListRow } from '../../../components/ui/ListRow'
import { LoadingState } from '../../../components/ui/LoadingState'
import { Segmented } from '../../../components/ui/Segmented'
import { Select } from '../../../components/ui/Select'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { DayPlan, Missing } from '../components/DayPlan'
import { WeekStrip } from '../components/WeekStrip'
import { businessToday, dayMonth, isIsoDate, weekDates, weekdayName } from '../lib/dates'
import { countAreas, countWorkers, hasMissingHours, inScope, plural } from '../lib/planning'
import { useReferenceData } from '../lib/useReferenceData'

type View = 'day' | 'week'

/** Schedule (UC-09, FR-028): planned work by day and by week. Planned work is never actual work. */
export default function SchedulePage() {
  const navigate = useNavigate()
  const { user, workspace } = useSession()
  const canPlan = usePermission('plans.edit')
  const { campaign, isLoading: campaignLoading } = useCurrentCampaign()
  const plans = useList('plans')
  const refs = useReferenceData()
  const [params, setParams] = useSearchParams()

  const today = businessToday(workspace.timezone)
  const dateParam = params.get('date')
  const selected: ISODate = isIsoDate(dateParam) ? dateParam : today
  const view: View = params.get('view') === 'week' ? 'week' : 'day'
  const propertyFilter = params.get('property') ?? ''

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }

  // Plans of the current campaign by date, each reduced to what the user may see and the filter keeps.
  const byDate = useMemo(() => {
    const map = new Map<ISODate, { plan: WorkPlan; assignments: PlanAssignment[] }[]>()
    if (!campaign) return map
    for (const plan of plans.data ?? []) {
      if (plan.campaignId !== campaign.id) continue
      const assignments = plan.assignments.filter(
        (a) => inScope(user, a.area.propertyId) && (!propertyFilter || a.area.propertyId === propertyFilter),
      )
      if (assignments.length === 0) continue
      map.set(plan.date, [...(map.get(plan.date) ?? []), { plan, assignments }])
    }
    return map
  }, [plans.data, campaign, user, propertyFilter])

  const hiddenByScope = useMemo(
    () => (plans.data ?? []).some((p) => p.campaignId === campaign?.id && p.assignments.some((a) => !inScope(user, a.area.propertyId))),
    [plans.data, campaign, user],
  )

  if (campaignLoading) return <LoadingState label="Loading schedule…" />
  if (!campaign) {
    return (
      <>
        <ScreenTitle title="Schedule" />
        <EmptyState
          icon={CalendarDays}
          title="No campaign to plan"
          action={
            <ButtonLink to="/app/campaigns" variant="secondary">
              Go to campaigns
            </ButtonLink>
          }
        >
          Plans belong to a harvest campaign. Create a campaign, or pick one at the top of the screen.
        </EmptyState>
      </>
    )
  }

  const editable = canPlan && campaign.status !== 'closed'
  const dayPlans = byDate.get(selected) ?? []
  const propertyOptions = campaign.coverage
    .filter((c) => inScope(user, c.propertyId))
    .map((c) => ({ value: c.propertyId, label: refs.properties.get(c.propertyId)?.name ?? 'Unknown property' }))

  let body
  if (plans.isPending || refs.isPending) body = <LoadingState label="Loading plans…" />
  else if (plans.isError || refs.isError) {
    body = (
      <ErrorState
        title="Couldn't load the schedule"
        action={
          <Button
            variant="secondary"
            onClick={() => {
              void plans.refetch()
              refs.refetch()
            }}
          >
            Try again
          </Button>
        }
      >
        This doesn't mean there is no plan. Check your connection and try again.
      </ErrorState>
    )
  } else if (view === 'week') {
    body = (
      <section aria-labelledby="week-heading" className="flex flex-col gap-2">
        <h2 id="week-heading" className="font-display text-section font-bold">
          Planned this week
        </h2>
        <Card flush>
          <ul className="divide-y divide-line">
            {weekDates(selected).map((date) => {
              const entries = byDate.get(date) ?? []
              const all = entries.flatMap((e) => e.assignments)
              const missing = all.some((a) => hasMissingHours(a) || a.task === null)
              const pending = entries.find((e) => e.plan.sync !== 'accepted')?.plan.sync
              return (
                <li key={date}>
                  <ListRow
                    onClick={() => update({ date, view: null })}
                    title={`${weekdayName(date, 'short')} ${dayMonth(date)}${date === today ? ' · Today' : ''}`}
                    meta={
                      all.length
                        ? `${plural(countWorkers(all), 'worker')} planned · ${plural(countAreas(all), 'area')}`
                        : 'No plan'
                    }
                    trailing={
                      all.length > 0 && (
                        <span className="flex flex-col items-end gap-1 text-caption">
                          {missing && <Missing>Details missing</Missing>}
                          {pending && <SyncStamp state={pending} />}
                        </span>
                      )
                    }
                  />
                </li>
              )
            })}
          </ul>
        </Card>
      </section>
    )
  } else {
    body = (
      <section aria-labelledby="day-heading" className="flex flex-col gap-3">
        <h2 id="day-heading" className="font-display text-section font-bold">
          Planned for {weekdayName(selected)} {dayMonth(selected)}
        </h2>
        {dayPlans.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            headingLevel="h3"
            title={`No plan for ${dayMonth(selected)}`}
            action={
              editable && (
                <ButtonLink to={`/app/plans/new?date=${selected}`} variant="secondary" icon={CalendarPlus}>
                  Plan this day
                </ButtonLink>
              )
            }
          >
            Nothing is planned{propertyFilter ? ' on this property' : ''}. That doesn't mean nobody works: work can be recorded
            directly without a plan.
          </EmptyState>
        ) : (
          dayPlans.map(({ plan, assignments }) => (
            <DayPlan key={plan.id} plan={plan} assignments={assignments} refs={refs} editTo={editable ? `/app/plans/${plan.id}/edit` : undefined} />
          ))
        )}
      </section>
    )
  }

  const copySource = dayPlans[0]?.plan
  return (
    <>
      <ScreenTitle title="Schedule" context="Planned work · not attendance or hours worked" />
      <WeekStrip selected={selected} today={today} planned={new Set(byDate.keys())} onSelect={(date) => update({ date })} />
      <Segmented<View>
        label="Schedule view"
        options={[
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
        ]}
        value={view}
        onChange={(v) => update({ view: v === 'week' ? 'week' : null })}
      />
      {propertyOptions.length > 1 && (
        <Field label="Property">
          <Select
            value={propertyFilter}
            onChange={(v) => update({ property: v || null })}
            options={[{ value: '', label: 'All properties' }, ...propertyOptions]}
          />
        </Field>
      )}
      {hiddenByScope && (
        <InlineAlert tone="info">Showing only the properties you have access to. Other properties may have planned work.</InlineAlert>
      )}
      {campaign.status === 'closed' && canPlan && (
        <InlineAlert tone="info" title="Campaign closed">
          Plans are kept as a reference and can't be changed.
        </InlineAlert>
      )}
      {body}
      {editable &&
        (copySource ? (
          <ActionDock split>
            <Button size="lg" variant="secondary" icon={Copy} onClick={() => navigate(`/app/plans/new?copyFrom=${copySource.id}`)}>
              Copy day
            </Button>
            <Button size="lg" icon={Plus} onClick={() => navigate(`/app/plans/new?date=${selected}`)}>
              Plan work
            </Button>
          </ActionDock>
        ) : (
          <ActionDock>
            <Button size="lg" icon={Plus} onClick={() => navigate(`/app/plans/new?date=${selected}`)}>
              Plan work
            </Button>
          </ActionDock>
        ))}
      <p className="sr-only" aria-live="polite">
        {view === 'day' ? `${formatDate(selected)}: ${dayPlans.length ? 'plan shown' : 'no plan'}` : ''}
      </p>
    </>
  )
}
