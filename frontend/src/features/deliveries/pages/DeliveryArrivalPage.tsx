import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Smartphone } from 'lucide-react'
import ActionDock from '../../../components/shell/ActionDock'
import FormScreen from '../../../components/shell/FormScreen'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { DateInput } from '../../../components/ui/DateInput'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { KeyValueList } from '../../../components/ui/KeyValueList'
import { TimeInput } from '../../../components/ui/TimeInput'
import { useToast } from '../../../components/ui/toastContext'
import { useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { businessToday, formatDateTime, formatTime, zonedParts } from '../../../lib/format'
import type { Delivery } from '../../../mocks/types'
import { FormBlocked, FormLoadError, FormLoading } from '../components/FormStates'
import { paths, toInstant } from '../lib/deliveryData'
import { useDeliveryData, type DeliveryData } from '../lib/useDeliveryData'

const TITLE = 'Confirm arrival'

function ArrivalForm({ delivery, data }: { delivery: Delivery; data: DeliveryData }) {
  const navigate = useNavigate()
  const { online, workspace } = useSession()
  const save = useSaveRecord('deliveries')
  const { showToast } = useToast()
  const today = businessToday(workspace.timezone)
  const [date, setDate] = useState(today)
  const [time, setTime] = useState(() => zonedParts(new Date().toISOString(), workspace.timezone).time)
  const [error, setError] = useState<string | null>(null)
  const closeTo = paths.detail(delivery.id)
  const driver = data.workers.get(delivery.driverWorkerId)?.fullName ?? 'Unknown driver'

  function submit(event: FormEvent) {
    event.preventDefault()
    const arrivedAt = toInstant(date, time, workspace.timezone)
    let problem: string | null = null
    if (!arrivedAt) problem = 'Enter the arrival date and time.'
    else if (Date.parse(arrivedAt) < Date.parse(delivery.departedAt)) problem = `Arrival must be after departure (${formatTime(delivery.departedAt, workspace.timezone)}).`
    else if (Date.parse(arrivedAt) > Date.now() + 60_000) problem = 'Arrival can’t be later than now.'
    setError(problem)
    if (problem || !arrivedAt) return
    save.mutate(
      { ...delivery, arrivedAt, status: 'delivered' },
      {
        onSuccess: (stored) => {
          const local = stored.sync === 'local'
          showToast(
            local ? `Arrival of trip ${delivery.tripNumber} saved on this phone` : `Arrival of trip ${delivery.tripNumber} confirmed`,
            local ? { icon: Smartphone } : undefined,
          )
          navigate(closeTo, { replace: true })
        },
      },
    )
  }

  return (
    <FormScreen
      title={`${TITLE} · trip ${delivery.tripNumber}`}
      closeTo={closeTo}
      onSubmit={submit}
      noValidate
      footer={
        <ActionDock split>
          <ButtonLink to={closeTo} variant="tertiary" size="lg">
            Cancel
          </ButtonLink>
          <Button type="submit" size="lg" loading={save.isPending}>
            Confirm arrival
          </Button>
        </ActionDock>
      }
    >
      <KeyValueList
        items={[
          { label: 'Departure', value: formatDateTime(delivery.departedAt, workspace.timezone) },
          { label: 'Driver', value: driver },
          { label: 'Vehicle', value: delivery.vehicle },
          { label: 'Destination', value: delivery.destination },
        ]}
      />
      {save.isError && (
        <InlineAlert tone="err" role="alert" title="Couldn't confirm the arrival">
          Your entries are still here. Try again.
        </InlineAlert>
      )}
      <div className="grid grid-cols-1 gap-3 min-[340px]:grid-cols-2">
        <Field label="Arrival date" required>
          <DateInput value={date} onChange={setDate} max={today} aria-invalid={error ? true : undefined} />
        </Field>
        <Field label="Arrival time" required error={error}>
          <TimeInput value={time} onChange={setTime} />
        </Field>
      </div>
      <InlineAlert tone="info" title="The trip will count towards totals">
        Once delivered, the trip counts in the campaign’s deliveries, weights and values.
        {online ? '' : ' You are offline: the arrival is kept on this phone and totals stay provisional until the server accepts it.'}
      </InlineAlert>
    </FormScreen>
  )
}

export default function DeliveryArrivalPage() {
  const { deliveryId = '' } = useParams()
  const { data, isLoading, isError, refetch } = useDeliveryData()
  const canRecord = usePermission('deliveries.record')
  const { workspace } = useSession()
  const closeTo = paths.detail(deliveryId)

  if (isLoading) return <FormLoading title={TITLE} closeTo={closeTo} />
  if (isError) return <FormLoadError title={TITLE} closeTo={closeTo} onRetry={refetch} />
  const delivery = data.deliveries.find((d) => d.id === deliveryId)
  if (!delivery)
    return (
      <FormBlocked title={TITLE} closeTo={paths.list} backLabel="Back to deliveries">
        <InlineAlert tone="warn" title="Trip not found">
          It may have been deleted on another phone.
        </InlineAlert>
      </FormBlocked>
    )
  if (!canRecord)
    return (
      <FormBlocked title={TITLE} closeTo={closeTo}>
        <InlineAlert tone="info" title="You can’t confirm arrivals">
          Confirming an arrival needs permission to record deliveries. Ask the owner if you need it.
        </InlineAlert>
      </FormBlocked>
    )
  if (delivery.status !== 'in_transport')
    return (
      <FormBlocked title={TITLE} closeTo={closeTo}>
        <InlineAlert tone="info" title={delivery.status === 'delivered' ? 'Already delivered' : 'This trip was cancelled'}>
          {delivery.status === 'delivered'
            ? `Trip ${delivery.tripNumber} arrived at ${formatDateTime(delivery.arrivedAt, workspace.timezone)}. To change the time, edit the trip.`
            : 'A cancelled trip can’t be confirmed. If the olives went again, register a new trip.'}
        </InlineAlert>
      </FormBlocked>
    )
  return <ArrivalForm delivery={delivery} data={data} />
}
