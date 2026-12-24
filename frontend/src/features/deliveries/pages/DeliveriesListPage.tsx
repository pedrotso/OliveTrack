import { useState } from 'react'
import { Plus, Truck, Users } from 'lucide-react'
import ActionDock from '../../../components/shell/ActionDock'
import ScreenTitle from '../../../components/shell/ScreenTitle'
import { useCurrentCampaign } from '../../../components/shell/currentCampaignContext'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { LoadingState } from '../../../components/ui/LoadingState'
import { RecordCard } from '../../../components/ui/RecordCard'
import { Stat } from '../../../components/ui/Stat'
import { DeliveryStatusTag } from '../../../components/ui/StatusTag'
import { usePermission, useSession } from '../../../data/session'
import { businessToday, formatDate, formatKg, formatTime, zonedParts } from '../../../lib/format'
import type { Delivery, DeliveryStatus } from '../../../mocks/types'
import { counts, deliveryInScope, paths } from '../lib/deliveryData'
import { useDeliveryData, type DeliveryData } from '../lib/useDeliveryData'

type Filter = 'today' | DeliveryStatus | 'all'

const filters: { value: Filter; label: string; empty: string }[] = [
  { value: 'today', label: 'Today', empty: 'No trips today' },
  { value: 'in_transport', label: 'In transport', empty: 'No trips in transport' },
  { value: 'delivered', label: 'Delivered', empty: 'No delivered trips yet' },
  { value: 'cancelled', label: 'Cancelled', empty: 'No cancelled trips' },
  { value: 'all', label: 'All', empty: 'No trips in this campaign yet' },
]

/** Today = left or arrived today, plus anything still on the road. */
function matches(delivery: Delivery, filter: Filter, today: string, timeZone: string): boolean {
  if (filter === 'all') return true
  if (filter === 'today')
    return (
      delivery.status === 'in_transport' ||
      zonedParts(delivery.departedAt, timeZone).date === today ||
      (delivery.arrivedAt !== null && zonedParts(delivery.arrivedAt, timeZone).date === today)
    )
  return delivery.status === filter
}

function tripTitle(d: Delivery, timeZone: string): string {
  if (d.status === 'delivered' && d.arrivedAt) return `Trip ${d.tripNumber} · arrived ${formatTime(d.arrivedAt, timeZone)}`
  return `Trip ${d.tripNumber} · left ${formatTime(d.departedAt, timeZone)}`
}

function TripCard({ delivery, data, today }: { delivery: Delivery; data: DeliveryData; today: string }) {
  const { workspace } = useSession()
  const ticket = data.ticketByDelivery.get(delivery.id)
  const driver = data.workers.get(delivery.driverWorkerId)?.fullName ?? 'Unknown driver'
  const eventDate = zonedParts(delivery.arrivedAt ?? delivery.departedAt, workspace.timezone).date
  const weight =
    delivery.status === 'cancelled' ? (
      <span className="text-small text-muted">Not counted towards totals</span>
    ) : ticket?.assignedKg != null ? (
      <span className="font-display text-[24px] leading-tight font-bold text-azeitona-600 tabular">{formatKg(ticket.assignedKg)}</span>
    ) : (
      <span className="text-muted">Weight not yet known</span>
    )

  return (
    <RecordCard sync={delivery.sync} to={paths.detail(delivery.id)} footer={weight}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <h3 className="font-bold">{tripTitle(delivery, workspace.timezone)}</h3>
        <DeliveryStatusTag status={delivery.status} />
      </div>
      <p className="flex flex-wrap gap-x-3.5 gap-y-1 text-small text-muted">
        <span className="inline-flex items-center gap-1">
          <Users aria-hidden="true" className="size-[15px] shrink-0" />
          {driver}
        </span>
        <span>{delivery.vehicle}</span>
        {ticket?.reference && <span>Ticket {ticket.reference}</span>}
        {eventDate !== today && <span>{formatDate(eventDate)}</span>}
      </p>
    </RecordCard>
  )
}

/** BR-038/BR-039: trips that arrived today and are Delivered, non-cancelled. */
function TodayTotals({ trips, data, today }: { trips: Delivery[]; data: DeliveryData; today: string }) {
  const { workspace } = useSession()
  const counted = trips.filter((d) => counts(d) && d.arrivedAt !== null && zonedParts(d.arrivedAt, workspace.timezone).date === today)
  const weights = counted.map((d) => data.ticketByDelivery.get(d.id)?.assignedKg ?? null)
  const known = weights.filter((w): w is number => w !== null)
  const missing = weights.length - known.length
  const provisional = counted.some((d) => d.sync === 'local' || d.sync === 'sending')
  const caption = missing > 0 ? `kg assigned · ${missing} without weight` : 'kg assigned'

  return (
    <section aria-labelledby="today-totals" className="flex flex-col gap-2">
      <h2 id="today-totals" className="font-display text-[19px] leading-tight font-bold">
        Delivered today
      </h2>
      <div className="grid grid-cols-1 gap-2.5 min-[300px]:grid-cols-2">
        <Stat value={counted.length} caption={counted.length === 1 ? 'trip counted' : 'trips counted'} />
        <Stat value={known.length ? known.reduce((a, b) => a + b, 0) : null} caption={caption} tone="harvest" />
      </div>
      <p className="text-caption text-muted">
        Only delivered trips count. Trips in transport or cancelled are left out.
        {provisional && ' Includes arrivals not yet accepted by the server.'}
      </p>
    </section>
  )
}

export default function DeliveriesListPage() {
  const { campaign, isLoading: campaignLoading } = useCurrentCampaign()
  const { user, workspace } = useSession()
  const canRecord = usePermission('deliveries.record')
  const { data, isLoading, isError, refetch } = useDeliveryData()
  const [filter, setFilter] = useState<Filter>('today')
  const today = businessToday(workspace.timezone)

  const trips = campaign
    ? data.deliveries
        .filter((d) => d.campaignId === campaign.id && deliveryInScope(user, d))
        .sort((a, b) => Date.parse(b.departedAt) - Date.parse(a.departedAt))
    : []
  const shown = trips.filter((d) => matches(d, filter, today, workspace.timezone))
  const active = filters.find((f) => f.value === filter)!

  let content
  if (isLoading || campaignLoading) content = <LoadingState label="Loading deliveries…" />
  else if (isError)
    content = (
      <ErrorState title="Couldn't load deliveries" action={<Button onClick={refetch}>Try again</Button>}>
        Check the connection and try again. Trips saved on this phone are safe.
      </ErrorState>
    )
  else if (!campaign)
    content = (
      <EmptyState title="No campaign to show" icon={Truck} action={<ButtonLink to="/app/campaigns" variant="secondary">Open campaigns</ButtonLink>}>
        Trips belong to a campaign. Create or start one first.
      </EmptyState>
    )
  else
    content = (
      <>
        <TodayTotals trips={trips} data={data} today={today} />
        <div role="group" aria-label="Show trips" className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={`inline-flex min-h-12 items-center rounded-full border-2 px-3.5 text-small font-bold ${
                filter === f.value ? 'border-ink bg-ink text-white' : 'border-line bg-surface text-ink hover:bg-olival-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <EmptyState title={active.empty} icon={Truck}>
            {canRecord ? 'Register a trip when a load leaves for the cooperative.' : 'Trips appear here once they are registered.'}
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-3" aria-label={`${active.label} trips`}>
            {shown.map((d) => (
              <li key={d.id}>
                <TripCard delivery={d} data={data} today={today} />
              </li>
            ))}
          </ul>
        )}
        {user.propertyScope !== 'all' && (
          <p className="text-caption text-muted">Showing trips with olives from the properties you have access to.</p>
        )}
      </>
    )

  return (
    <>
      <ScreenTitle title="Deliveries" />
      {content}
      {canRecord && campaign && (
        <ActionDock>
          <ButtonLink to={paths.new} size="lg" block icon={Plus}>
            Register trip
          </ButtonLink>
        </ActionDock>
      )}
    </>
  )
}
