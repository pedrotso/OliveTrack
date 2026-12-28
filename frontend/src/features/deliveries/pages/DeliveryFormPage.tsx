import { useId, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Pencil, Plus, Smartphone, X } from 'lucide-react'
import ActionDock from '../../../components/shell/ActionDock'
import FormScreen from '../../../components/shell/FormScreen'
import { useCurrentCampaign } from '../../../components/shell/currentCampaignContext'
import { Button, ButtonLink, IconButton } from '../../../components/ui/Button'
import { Checkbox } from '../../../components/ui/Checkbox'
import { DateInput } from '../../../components/ui/DateInput'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { Select } from '../../../components/ui/Select'
import { TextInput } from '../../../components/ui/TextInput'
import { TimeInput } from '../../../components/ui/TimeInput'
import { useToast } from '../../../components/ui/toastContext'
import { useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { businessToday, formatKg, formatTime, zonedParts } from '../../../lib/format'
import { newId } from '../../../lib/ids'
import type { Campaign, Delivery, DeliverySource, Parcel } from '../../../mocks/types'
import { FieldsetTitle, FormBlocked, FormLoadError, FormLoading } from '../components/FormStates'
import { SourceSheet } from '../components/SourceSheet'
import {
  areaKey,
  areaLabel,
  coverageOptions,
  nextTripNumber,
  originLabels,
  paths,
  toInstant,
} from '../lib/deliveryData'
import { useDeliveryData, type DeliveryData } from '../lib/useDeliveryData'

type Errors = Partial<Record<'sources' | 'driver' | 'vehicle' | 'destination' | 'departure' | 'arrival', string>>

interface TripFormProps {
  delivery: Delivery | undefined
  campaign: Campaign
  data: DeliveryData
  parcelList: Parcel[]
}

function TripForm({ delivery, campaign, data, parcelList }: TripFormProps) {
  const navigate = useNavigate()
  const { user, workspace } = useSession()
  const canManageWorkers = usePermission('workers.manage')
  const save = useSaveRecord('deliveries')
  const { showToast } = useToast()
  const listIds = { vehicles: useId(), destinations: useId() }

  const recent = [...data.deliveries].sort((a, b) => Date.parse(b.departedAt) - Date.parse(a.departedAt))
  const [sources, setSources] = useState<DeliverySource[]>(delivery?.sources ?? [])
  const [driverId, setDriverId] = useState(delivery?.driverWorkerId ?? '')
  const [vehicle, setVehicle] = useState(delivery?.vehicle ?? '')
  const [destination, setDestination] = useState(delivery?.destination ?? recent[0]?.destination ?? '')
  const [documentRef, setDocumentRef] = useState(delivery?.transportDocumentRef ?? '')
  const today = businessToday(workspace.timezone)
  const [departed] = useState(() => zonedParts(delivery?.departedAt ?? new Date().toISOString(), workspace.timezone))
  const arrived = delivery?.arrivedAt ? zonedParts(delivery.arrivedAt, workspace.timezone) : null
  const [departureDate, setDepartureDate] = useState(departed.date)
  const [departureTime, setDepartureTime] = useState(departed.time)
  const [past, setPast] = useState(delivery?.status === 'delivered')
  const [arrivalDate, setArrivalDate] = useState(arrived?.date ?? today)
  const [arrivalTime, setArrivalTime] = useState(arrived?.time ?? '')
  const [errors, setErrors] = useState<Errors>({})
  const [sheet, setSheet] = useState<{ index: number | null } | null>(null)

  const tripNumber = delivery?.tripNumber ?? nextTripNumber(data.deliveries, campaign.id)
  const options = coverageOptions(campaign, user, data, parcelList)
  // A source outside today's coverage or scope stays selectable when editing it.
  for (const s of sources) {
    if (!options.some((o) => o.key === areaKey(s.area))) options.push({ key: areaKey(s.area), label: areaLabel(s.area, data), area: s.area, variety: s.variety })
  }

  const drivers = data.workerList.filter((w) => w.isDriver && (w.active || w.id === delivery?.driverWorkerId))
  const driverOptions = drivers
    .map((w) => ({ value: w.id, label: w.active ? w.fullName : `${w.fullName} (inactive)` }))
    .sort((a, b) => a.label.localeCompare(b.label))
  const vehicles = [...new Set(recent.map((d) => d.vehicle))]
  const destinations = [...new Set(recent.map((d) => d.destination))]

  function saveSource(source: DeliverySource) {
    const index = sheet?.index ?? null
    setSources((current) => (index === null ? [...current, source] : current.map((s, i) => (i === index ? source : s))))
    setErrors((e) => ({ ...e, sources: undefined }))
    setSheet(null)
  }

  function validate(): { errors: Errors; departedAt: string | null; arrivedAt: string | null } {
    const next: Errors = {}
    const now = Date.now()
    const departedAt = toInstant(departureDate, departureTime, workspace.timezone)
    const arrivedAt = past ? toInstant(arrivalDate, arrivalTime, workspace.timezone) : null
    if (sources.length === 0) next.sources = 'Add at least one place the olives came from.'
    if (!driverId) next.driver = 'Choose the driver.'
    if (!vehicle.trim()) next.vehicle = 'Enter the vehicle, e.g. its plate.'
    if (!destination.trim()) next.destination = 'Enter where the olives are going.'
    if (!departedAt) next.departure = 'Enter the departure date and time.'
    else if (Date.parse(departedAt) > now + 60_000) next.departure = 'Departure can’t be later than now.'
    if (past) {
      if (!arrivedAt) next.arrival = 'Enter the arrival date and time.'
      else if (departedAt && Date.parse(arrivedAt) < Date.parse(departedAt)) next.arrival = `Arrival must be after departure (${formatTime(departedAt, workspace.timezone)}).`
      else if (Date.parse(arrivedAt) > now + 60_000) next.arrival = 'Arrival can’t be later than now.'
    }
    return { errors: next, departedAt, arrivedAt }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const result = validate()
    setErrors(result.errors)
    if (Object.keys(result.errors).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"], [data-error]')?.focus())
      return
    }
    const record: Delivery = {
      id: delivery?.id ?? newId(),
      workspaceId: workspace.id,
      revision: delivery?.revision ?? 0,
      sync: 'local',
      updatedAt: new Date().toISOString(),
      campaignId: campaign.id,
      tripNumber,
      sources,
      driverWorkerId: driverId,
      vehicle: vehicle.trim(),
      destination: destination.trim(),
      transportDocumentRef: documentRef.trim() || null,
      departedAt: result.departedAt!,
      arrivedAt: past ? result.arrivedAt : null,
      status: past ? 'delivered' : 'in_transport',
      cancellationReason: null,
    }
    save.mutate(record, {
      onSuccess: (stored) => {
        const local = stored.sync === 'local'
        showToast(local ? `Trip ${tripNumber} saved on this phone` : `Trip ${tripNumber} saved`, local ? { icon: Smartphone } : undefined)
        navigate(paths.detail(stored.id), { replace: true })
      },
    })
  }

  const closeTo = delivery ? paths.detail(delivery.id) : paths.list
  const sheetSource = sheet === null ? null : sheet.index === null ? 'new' : sources[sheet.index]

  return (
    <>
      <FormScreen
        title={delivery ? `Edit trip ${tripNumber}` : 'Register trip'}
        closeTo={closeTo}
        onSubmit={submit}
        noValidate
        footer={
          <ActionDock split>
            <ButtonLink to={closeTo} variant="tertiary" size="lg">
              Cancel
            </ButtonLink>
            <Button type="submit" size="lg" loading={save.isPending}>
              Save trip
            </Button>
          </ActionDock>
        }
      >
        <p className="text-small text-muted">
          {campaign.name} · Trip {tripNumber}
        </p>
        {save.isError && (
          <InlineAlert tone="err" role="alert" title="Couldn't save the trip">
            Your entries are still here. Try again.
          </InlineAlert>
        )}

        <FieldsetTitle>Where the olives came from</FieldsetTitle>
        {options.length === 0 ? (
          <InlineAlert tone="warn" title="No areas to choose">
            This campaign covers no property you have access to.
          </InlineAlert>
        ) : (
          <>
            {sources.length > 0 && (
              <ul className="flex flex-col gap-2" aria-label="Sources">
                {sources.map((s, i) => (
                  <li key={`${areaKey(s.area)}-${i}`} className="flex items-center gap-1 rounded-control border-2 border-olival-600 bg-surface py-1.5 pr-1 pl-3">
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold break-words">{areaLabel(s.area, data)}</span>
                      <span className="block text-caption text-muted">
                        {[s.variety, s.origin && originLabels[s.origin].toLowerCase(), s.knownKg !== null ? formatKg(s.knownKg) : 'kg not yet known']
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <IconButton icon={Pencil} label={`Change source ${areaLabel(s.area, data)}`} onClick={() => setSheet({ index: i })} />
                    <IconButton icon={X} label={`Remove source ${areaLabel(s.area, data)}`} onClick={() => setSources((c) => c.filter((_, j) => j !== i))} />
                  </li>
                ))}
              </ul>
            )}
            {errors.sources && (
              <p role="alert" data-error tabIndex={-1} className="text-small font-bold text-err">
                {errors.sources}
              </p>
            )}
            <Button variant="secondary" size="sm" icon={Plus} className="self-start" onClick={() => setSheet({ index: null })}>
              Add source
            </Button>
            <p className="text-caption text-muted">
              Enter kilos only where they are known. Unknown kilos stay unallocated; the load is never split by percentage.
            </p>
          </>
        )}

        <FieldsetTitle>Transport</FieldsetTitle>
        <Field label="Driver" required error={errors.driver}>
          <Select value={driverId} onChange={setDriverId} placeholder="Choose the driver" options={driverOptions} disabled={driverOptions.length === 0} />
        </Field>
        {driverOptions.length === 0 && (
          <InlineAlert tone="info" title="No drivers registered">
            The driver must be a registered worker marked as a driver.{' '}
            {canManageWorkers ? (
              <ButtonLink to={paths.newWorker} variant="tertiary" size="sm" className="-ml-2.5">
                Add a worker
              </ButtonLink>
            ) : (
              'Ask the owner to add one.'
            )}
          </InlineAlert>
        )}
        <Field label="Vehicle" required error={errors.vehicle} hint="Plate or description, e.g. tractor with trailer.">
          <TextInput value={vehicle} onChange={(e) => setVehicle(e.target.value)} list={listIds.vehicles} autoComplete="off" />
        </Field>
        <datalist id={listIds.vehicles}>
          {vehicles.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        <Field label="Destination" required error={errors.destination} hint="Pick a known destination or type a new one.">
          <TextInput value={destination} onChange={(e) => setDestination(e.target.value)} list={listIds.destinations} autoComplete="off" />
        </Field>
        <datalist id={listIds.destinations}>
          {destinations.map((d) => (
            <option key={d} value={d} />
          ))}
        </datalist>
        <div className="grid grid-cols-1 gap-3 min-[340px]:grid-cols-2">
          <Field label="Departure date" required>
            <DateInput value={departureDate} onChange={setDepartureDate} max={today} aria-invalid={errors.departure ? true : undefined} />
          </Field>
          <Field label="Departure time" required error={errors.departure}>
            <TimeInput value={departureTime} onChange={setDepartureTime} />
          </Field>
        </div>
        <Field label="Transport document" hint="Optional reference. The origin declared on the document is kept apart from the sources above.">
          <TextInput value={documentRef} onChange={(e) => setDocumentRef(e.target.value)} autoComplete="off" />
        </Field>

        {delivery?.status !== 'delivered' && (
          <Checkbox checked={past} onChange={setPast} label="Register past trip: it has already arrived" />
        )}
        {past && (
          <>
            <div className="grid grid-cols-1 gap-3 min-[340px]:grid-cols-2">
              <Field label="Arrival date" required>
                <DateInput value={arrivalDate} onChange={setArrivalDate} max={today} aria-invalid={errors.arrival ? true : undefined} />
              </Field>
              <Field label="Arrival time" required error={errors.arrival}>
                <TimeInput value={arrivalTime} onChange={setArrivalTime} />
              </Field>
            </div>
            {!delivery && (
              <p className="text-caption text-muted">
                The trip is saved as delivered and counts towards totals. These are the times of the trip; the date you enter it is kept separately.
              </p>
            )}
          </>
        )}
        {!past && !delivery && (
          <p className="text-caption text-muted">The trip is saved as in transport. Confirm the arrival when it reaches the cooperative.</p>
        )}
      </FormScreen>
      <SourceSheet editing={sheetSource} options={options} onSave={saveSource} onClose={() => setSheet(null)} />
    </>
  )
}

export default function DeliveryFormPage() {
  const { deliveryId } = useParams()
  const { campaign: current, campaigns, isLoading: campaignLoading } = useCurrentCampaign()
  const { data, isLoading, isError, refetch, parcelList } = useDeliveryData()
  const canRecord = usePermission('deliveries.record')
  const canCorrect = usePermission('deliveries.correct')
  const canManageCampaigns = usePermission('campaigns.manage')

  const editing = deliveryId !== undefined
  const title = editing ? 'Edit trip' : 'Register trip'
  const closeTo = editing ? paths.detail(deliveryId) : paths.list
  const backLabel = editing ? 'Back to trip' : 'Back to deliveries'

  if (isLoading || campaignLoading) return <FormLoading title={title} closeTo={closeTo} />
  if (isError) return <FormLoadError title={title} closeTo={closeTo} onRetry={refetch} />

  const delivery = editing ? data.deliveries.find((d) => d.id === deliveryId) : undefined
  if (editing && !delivery)
    return (
      <FormBlocked title={title} closeTo={paths.list} backLabel="Back to deliveries">
        <InlineAlert tone="warn" title="Trip not found">
          It may have been deleted on another phone.
        </InlineAlert>
      </FormBlocked>
    )

  const campaign = delivery ? campaigns.find((c) => c.id === delivery.campaignId) : current
  if (!campaign)
    return (
      <FormBlocked title={title} closeTo={paths.list} backLabel="Back to deliveries">
        <InlineAlert tone="warn" title="No campaign">
          Trips belong to a campaign. Create or start one first.
        </InlineAlert>
      </FormBlocked>
    )

  if (editing ? !canCorrect : !canRecord)
    return (
      <FormBlocked title={title} closeTo={closeTo} backLabel={backLabel}>
        <InlineAlert tone="info" title={editing ? 'You can’t change trips' : 'You can’t register trips'}>
          {editing ? 'Correcting a saved trip needs permission to correct deliveries.' : 'Registering trips needs permission to record deliveries.'} Ask
          the owner if you need it.
        </InlineAlert>
      </FormBlocked>
    )

  if (delivery?.status === 'cancelled')
    return (
      <FormBlocked title={title} closeTo={closeTo} backLabel={backLabel}>
        <InlineAlert tone="info" title="This trip was cancelled">
          A cancelled trip can’t be changed or restored. If the olives went again, register a new trip.
        </InlineAlert>
      </FormBlocked>
    )

  if (campaign.status === 'closed')
    return (
      <FormBlocked title={title} closeTo={closeTo} backLabel={backLabel}>
        <InlineAlert tone="warn" title="Campaign is closed">
          {editing ? 'Reopen' : 'Trips can’t be added to a closed campaign. Reopen'} {campaign.name} first
          {editing ? ' to correct this trip.' : '.'}
          {!canManageCampaigns && ' Ask the owner to reopen it.'}
        </InlineAlert>
        {canManageCampaigns && (
          <ButtonLink to={paths.reopenCampaign(campaign.id)} variant="secondary" className="self-start">
            Reopen campaign
          </ButtonLink>
        )}
      </FormBlocked>
    )

  return <TripForm key={delivery?.id ?? 'new'} delivery={delivery} campaign={campaign} data={data} parcelList={parcelList} />
}
