import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Smartphone } from 'lucide-react'
import FormScreen from '../../../components/shell/FormScreen'
import { DateInput } from '../../../components/ui/DateInput'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { NumberInput } from '../../../components/ui/NumberInput'
import { Segmented } from '../../../components/ui/Segmented'
import { TextArea } from '../../../components/ui/TextArea'
import { TextInput } from '../../../components/ui/TextInput'
import { TimeInput } from '../../../components/ui/TimeInput'
import { useToast } from '../../../components/ui/toastContext'
import { useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { businessToday, zonedParts } from '../../../lib/format'
import { newId } from '../../../lib/ids'
import type { Campaign, Delivery, EvidenceFile, WeighingTicket } from '../../../mocks/types'
import { DeliveryGate } from '../components/DeliveryGate'
import { EvidenceField } from '../components/EvidenceField'
import { FieldsetTitle, FormBlocked, FormFooter } from '../components/FormStates'
import { durationMismatch, elapsedSeconds, paths, toInstant } from '../lib/deliveryData'
import type { DeliveryData } from '../lib/useDeliveryData'
import { useSaveEvidence } from '../lib/useSaveEvidence'

const TITLE = 'Weighing ticket'
type Penalty = 'yes' | 'no' | 'unknown'
type Errors = Partial<Record<'assigned' | 'total' | 'sharecrop' | 'end' | 'duration', string>>

const penaltyOptions: { value: Penalty; label: string }[] = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
  { value: 'unknown', label: 'Unknown' },
]

function TicketForm({ delivery, data, campaign, ticket }: { delivery: Delivery; data: DeliveryData; campaign: Campaign | undefined; ticket: WeighingTicket | undefined }) {
  const navigate = useNavigate()
  const { workspace } = useSession()
  const canWeigh = usePermission('weighing.record')
  const canViewMoney = usePermission('financial.view')
  const save = useSaveRecord('tickets')
  const saveEvidence = useSaveEvidence()
  const { showToast } = useToast()
  const readOnly = !canWeigh

  const timeZone = workspace.timezone
  const clockOf = (instant: string) => {
    const { time, seconds } = zonedParts(instant, timeZone)
    return `${time}:${seconds}`
  }

  const [reference, setReference] = useState(ticket?.reference ?? '')
  const [cooperative, setCooperative] = useState(ticket?.cooperative ?? delivery.destination)
  const [ticketDate, setTicketDate] = useState(ticket ? (ticket.ticketDate ?? '') : delivery.arrivedAt ? zonedParts(delivery.arrivedAt, timeZone).date : businessToday(timeZone))
  const [assignedKg, setAssignedKg] = useState(ticket?.assignedKg ?? null)
  const [totalKg, setTotalKg] = useState(ticket?.totalKg ?? null)
  const [sharecrop, setSharecrop] = useState(ticket?.sharecropPct ?? null)
  const [start, setStart] = useState(ticket?.processingStart ? clockOf(ticket.processingStart) : '')
  const [end, setEnd] = useState(ticket?.processingEnd ? clockOf(ticket.processingEnd) : '')
  const [duration, setDuration] = useState(ticket?.printedDurationSec ?? null)
  const [penalty, setPenalty] = useState<Penalty>(ticket?.penaltyIncluded == null ? 'unknown' : ticket.penaltyIncluded ? 'yes' : 'no')
  const [adjustments, setAdjustments] = useState(ticket?.adjustments ?? '')
  const [evidence, setEvidence] = useState<EvidenceFile[]>(() =>
    (ticket?.evidenceIds ?? []).map((id) => data.files.get(id)).filter((f): f is EvidenceFile => f !== undefined),
  )
  const [errors, setErrors] = useState<Errors>({})
  const closeTo = paths.detail(delivery.id)
  const isNew = (id: string) => !data.files.has(id)

  // Processing times are wall-clock times on the ticket date (or the arrival date while it is unknown).
  const processingDate = ticketDate || zonedParts(delivery.arrivedAt ?? delivery.departedAt, timeZone).date
  const processingStart = toInstant(processingDate, start, timeZone)
  const processingEnd = toInstant(processingDate, end, timeZone)
  const elapsed = elapsedSeconds(processingStart, processingEnd)
  const mismatch = durationMismatch({ processingStart, processingEnd, printedDurationSec: duration })

  async function submit(event: FormEvent) {
    event.preventDefault()
    const next: Errors = {}
    if (assignedKg !== null && assignedKg <= 0) next.assigned = 'Enter kilos above 0, or leave it empty if not known.'
    if (totalKg !== null && totalKg <= 0) next.total = 'Enter kilos above 0, or leave it empty if not known.'
    if (sharecrop !== null && (sharecrop <= 0 || sharecrop > 100)) next.sharecrop = 'Enter a percentage between 0 and 100.'
    if (elapsed !== null && elapsed < 0) next.end = `The end must be after the start (${start}).`
    if (duration !== null && (duration < 0 || !Number.isInteger(duration))) next.duration = 'Enter whole seconds, e.g. 360.'
    setErrors(next)
    if (Object.keys(next).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    try {
      const evidenceIds = await saveEvidence.mutateAsync({ files: evidence, isNew })
      const stored = await save.mutateAsync({
        id: ticket?.id ?? newId(),
        workspaceId: workspace.id,
        revision: ticket?.revision ?? 0,
        sync: 'local',
        updatedAt: new Date().toISOString(),
        deliveryId: delivery.id,
        reference: reference.trim() || null,
        cooperative: cooperative.trim() || null,
        ticketDate: ticketDate || null,
        assignedKg,
        totalKg,
        sharecropPct: sharecrop,
        processingStart,
        processingEnd,
        printedDurationSec: duration,
        penaltyIncluded: penalty === 'unknown' ? null : penalty === 'yes',
        adjustments: adjustments.trim() || null,
        evidenceIds,
      })
      const local = stored.sync === 'local'
      showToast(local ? 'Ticket saved on this phone' : 'Ticket saved', local ? { icon: Smartphone } : undefined)
      navigate(closeTo, { replace: true })
    } catch {
      // The alert below reports it; the entries stay in the form.
    }
  }

  return (
    <FormScreen
      title={`${TITLE} · trip ${delivery.tripNumber}`}
      closeTo={closeTo}
      onSubmit={readOnly ? undefined : submit}
      noValidate
      footer={<FormFooter closeTo={closeTo} readOnly={readOnly} saving={save.isPending || saveEvidence.isPending} saveLabel="Save ticket" />}
    >
      {readOnly && (
        <InlineAlert tone="info" title="View only">
          Adding or changing tickets needs permission to record weighing.
        </InlineAlert>
      )}
      {!readOnly && campaign?.status === 'closed' && (
        <InlineAlert tone="info" title="Campaign is closed">
          You can still add or correct the ticket of this trip without reopening the campaign.
        </InlineAlert>
      )}
      {delivery.status === 'in_transport' && (
        <InlineAlert tone="info" title="Trip still in transport">
          The ticket is kept with the trip and counts once the arrival is confirmed.
        </InlineAlert>
      )}
      {(save.isError || saveEvidence.isError) && (
        <InlineAlert tone="err" role="alert" title="Couldn't save the ticket">
          Your entries are still here. Try again.
        </InlineAlert>
      )}

      <Field label="Ticket reference" hint="TICKET number as printed.">
        <TextInput value={reference} onChange={(e) => setReference(e.target.value)} disabled={readOnly} autoComplete="off" />
      </Field>
      <Field label="Cooperative">
        <TextInput value={cooperative} onChange={(e) => setCooperative(e.target.value)} disabled={readOnly} autoComplete="off" />
      </Field>
      <Field label="Ticket date" hint="FECHA on the ticket.">
        <DateInput value={ticketDate} onChange={setTicketDate} disabled={readOnly} />
      </Field>

      <FieldsetTitle>Weights</FieldsetTitle>
      <Field label="Assigned weight" hint="KILOS ASIGNADOS: the weight the cooperative accepted. Leave empty if not legible." error={errors.assigned}>
        <NumberInput value={assignedKg} onChange={setAssignedKg} unit="kg" disabled={readOnly} />
      </Field>
      <Field label="Total weight" hint="KILOS TOTALES: kept separately; never used to fill in the assigned weight." error={errors.total}>
        <NumberInput value={totalKg} onChange={setTotalKg} unit="kg" disabled={readOnly} />
      </Field>
      <Field label="Sharecrop" hint="MEDIANERIA: share of the weight accepted by the cooperative. It is not the oil yield." error={errors.sharecrop}>
        <NumberInput value={sharecrop} onChange={setSharecrop} unit="%" decimals={2} disabled={readOnly} />
      </Field>

      <FieldsetTitle>Processing</FieldsetTitle>
      <div className="grid grid-cols-1 gap-3 min-[340px]:grid-cols-2">
        <Field label="Start" hint="H. INI">
          <TimeInput value={start} onChange={setStart} step={1} disabled={readOnly} />
        </Field>
        <Field label="End" hint="H. FIN" error={errors.end}>
          <TimeInput value={end} onChange={setEnd} step={1} disabled={readOnly} />
        </Field>
      </div>
      <Field label="Printed duration" hint="TIEMPO EMPLEADO, in seconds, as printed." error={errors.duration}>
        <NumberInput value={duration} onChange={setDuration} unit="s" disabled={readOnly} />
      </Field>
      {mismatch !== null && mismatch >= 0 && (
        <InlineAlert tone="warn" title="Durations don’t match">
          Start to end is {elapsed} s, the ticket prints {duration} s. Both values are kept as reported and the ticket is flagged for review.
        </InlineAlert>
      )}
      <Field label="Penalty included" hint="Whether the reported weight already includes the cooperative’s penalty. Nothing is deducted again." group>
        <Segmented options={penaltyOptions} value={penalty} onChange={setPenalty} disabled={readOnly} />
      </Field>
      <Field label="Adjustments" hint="Known adjustments as reported, e.g. leaves and dirt.">
        <TextArea value={adjustments} onChange={(e) => setAdjustments(e.target.value)} rows={3} disabled={readOnly} />
      </Field>

      <EvidenceField value={evidence} onChange={setEvidence} isNew={isNew} canView={canViewMoney} disabled={readOnly} />
    </FormScreen>
  )
}

export default function TicketFormPage() {
  const canWeigh = usePermission('weighing.record')
  return (
    <DeliveryGate title={TITLE}>
      {({ delivery, data, campaign }) => {
        const ticket = data.ticketByDelivery.get(delivery.id)
        const closeTo = paths.detail(delivery.id)
        if (!ticket && delivery.status === 'cancelled')
          return (
            <FormBlocked title={TITLE} closeTo={closeTo}>
              <InlineAlert tone="info" title="This trip was cancelled">
                A cancelled trip takes no weighing ticket.
              </InlineAlert>
            </FormBlocked>
          )
        if (!ticket && !canWeigh)
          return (
            <FormBlocked title={TITLE} closeTo={closeTo}>
              <InlineAlert tone="info" title="No ticket yet">
                Adding a ticket needs permission to record weighing.
              </InlineAlert>
            </FormBlocked>
          )
        return <TicketForm key={ticket?.id ?? 'new'} delivery={delivery} data={data} campaign={campaign} ticket={ticket} />
      }}
    </DeliveryGate>
  )
}
