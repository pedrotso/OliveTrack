import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lock, Smartphone } from 'lucide-react'
import FormScreen from '../../../components/shell/FormScreen'
import { ButtonLink } from '../../../components/ui/Button'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { DateInput } from '../../../components/ui/DateInput'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { NumberInput } from '../../../components/ui/NumberInput'
import { Segmented } from '../../../components/ui/Segmented'
import { TextArea } from '../../../components/ui/TextArea'
import { TextInput } from '../../../components/ui/TextInput'
import { useToast } from '../../../components/ui/toastContext'
import { useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { businessToday, formatKg } from '../../../lib/format'
import { newId } from '../../../lib/ids'
import type { Campaign, CooperativeValue, Delivery, EvidenceFile, ValueClassification, WeighingTicket } from '../../../mocks/types'
import { DeliveryGate } from '../components/DeliveryGate'
import { EvidenceField } from '../components/EvidenceField'
import { FormBlocked, FormFooter } from '../components/FormStates'
import { paths } from '../lib/deliveryData'
import type { DeliveryData } from '../lib/useDeliveryData'
import { useSaveEvidence } from '../lib/useSaveEvidence'

const TITLE = 'Cooperative value'

const classificationOptions: { value: ValueClassification; label: string }[] = [
  { value: 'provisional', label: 'Provisional' },
  { value: 'final', label: 'Final' },
]

interface ValueFormProps {
  delivery: Delivery
  data: DeliveryData
  campaign: Campaign | undefined
  ticket: WeighingTicket
  value: CooperativeValue | undefined
}

function ValueForm({ delivery, data, campaign, ticket, value }: ValueFormProps) {
  const navigate = useNavigate()
  const { workspace } = useSession()
  const readOnly = !usePermission('financial.edit')
  const save = useSaveRecord('values')
  const saveEvidence = useSaveEvidence()
  const { showToast } = useToast()

  const [amount, setAmount] = useState(value?.amountEur ?? null)
  const [reportedDate, setReportedDate] = useState(value ? (value.reportedDate ?? '') : businessToday(workspace.timezone))
  const [classification, setClassification] = useState<ValueClassification>(value?.classification ?? 'provisional')
  const [sourceRef, setSourceRef] = useState(value?.sourceRef ?? '')
  const [notes, setNotes] = useState(value?.notes ?? '')
  const [evidence, setEvidence] = useState<EvidenceFile[]>(() =>
    (value?.evidenceIds ?? []).map((id) => data.files.get(id)).filter((f): f is EvidenceFile => f !== undefined),
  )
  const [errors, setErrors] = useState<{ amount?: string; date?: string }>({})
  const [confirmDowngrade, setConfirmDowngrade] = useState(false)
  const closeTo = paths.detail(delivery.id)
  const isNew = (id: string) => !data.files.has(id)

  async function store() {
    setConfirmDowngrade(false)
    try {
      const evidenceIds = await saveEvidence.mutateAsync({ files: evidence, isNew })
      const stored = await save.mutateAsync({
        id: value?.id ?? newId(),
        workspaceId: workspace.id,
        revision: value?.revision ?? 0,
        sync: 'local',
        updatedAt: new Date().toISOString(),
        ticketId: ticket.id,
        amountEur: amount,
        reportedDate: reportedDate || null,
        classification,
        sourceRef: sourceRef.trim() || null,
        notes: notes.trim() || null,
        evidenceIds,
      })
      const local = stored.sync === 'local'
      showToast(local ? 'Value saved on this phone' : 'Value saved', local ? { icon: Smartphone } : undefined)
      navigate(closeTo, { replace: true })
    } catch {
      // Reported below; the entries stay in the form.
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const next: typeof errors = {}
    if (amount !== null && amount < 0) next.amount = 'Enter the amount as reported, without a minus sign.'
    if (amount !== null && !reportedDate) next.date = 'Enter the date the cooperative reported this amount.'
    setErrors(next)
    if (Object.keys(next).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    // UC-18 A3: going back from final to provisional needs an explicit confirmation.
    if (value?.classification === 'final' && classification === 'provisional') setConfirmDowngrade(true)
    else void store()
  }

  return (
    <>
      <FormScreen
        title={`${TITLE} · trip ${delivery.tripNumber}`}
        closeTo={closeTo}
        onSubmit={readOnly ? undefined : submit}
        noValidate
        footer={<FormFooter closeTo={closeTo} readOnly={readOnly} saving={save.isPending || saveEvidence.isPending} saveLabel="Save value" />}
      >
        <p className="text-small text-muted">
          Ticket {ticket.reference ?? 'without reference'}
          {ticket.assignedKg !== null ? ` · ${formatKg(ticket.assignedKg)} assigned` : ' · assigned weight not yet known'}
        </p>
        {readOnly && (
          <InlineAlert tone="info" title="View only">
            Entering or correcting amounts needs permission to edit financial data.
          </InlineAlert>
        )}
        {!readOnly && campaign?.status === 'closed' && (
          <InlineAlert tone="info" title="Campaign is closed">
            You can still enter or correct a late amount without reopening the campaign.
          </InlineAlert>
        )}
        {delivery.status === 'in_transport' && (
          <InlineAlert tone="info" title="Trip still in transport">
            The value is kept with the trip and counts once the arrival is confirmed.
          </InlineAlert>
        )}
        {(save.isError || saveEvidence.isError) && (
          <InlineAlert tone="err" role="alert" title="Couldn't save the value">
            Your entries are still here. Try again.
          </InlineAlert>
        )}

        <Field
          label="Amount"
          hint={amount === null ? 'No amount reported yet. Leave it empty until the cooperative reports one; empty is not 0 €.' : 'As reported by the cooperative. Nothing is calculated or deducted.'}
          error={errors.amount}
        >
          <NumberInput value={amount} onChange={setAmount} unit="€" decimals={2} disabled={readOnly} />
        </Field>
        <Field label="Reporting date" error={errors.date}>
          <DateInput value={reportedDate} onChange={setReportedDate} disabled={readOnly} />
        </Field>
        <Field label="Classification" hint="A final value replaces the provisional one." group>
          <Segmented options={classificationOptions} value={classification} onChange={setClassification} disabled={readOnly} />
        </Field>
        <Field label="Source reference" hint="Statement or advance number.">
          <TextInput value={sourceRef} onChange={(e) => setSourceRef(e.target.value)} disabled={readOnly} autoComplete="off" />
        </Field>
        <Field label="Notes">
          <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} disabled={readOnly} />
        </Field>
        <EvidenceField value={evidence} onChange={setEvidence} isNew={isNew} disabled={readOnly} />
      </FormScreen>
      <ConfirmSheet
        open={confirmDowngrade}
        title="Mark the value as provisional?"
        consequence="The value was final. It stays the one current amount, now marked provisional until the cooperative confirms it again."
        confirmLabel="Yes, mark provisional"
        cancelLabel="Keep it final"
        busy={save.isPending}
        onConfirm={() => void store()}
        onCancel={() => setConfirmDowngrade(false)}
      />
    </>
  )
}

export default function CooperativeValueFormPage() {
  const canViewMoney = usePermission('financial.view')
  const canEditMoney = usePermission('financial.edit')
  const canWeigh = usePermission('weighing.record')
  return (
    <DeliveryGate title={TITLE}>
      {({ delivery, data, campaign }) => {
        const closeTo = paths.detail(delivery.id)
        const ticket = data.ticketByDelivery.get(delivery.id)
        const value = ticket ? data.valueByTicket.get(ticket.id) : undefined
        if (!canViewMoney)
          return (
            <FormBlocked title={TITLE} closeTo={closeTo}>
              <InlineAlert tone="info" title="Access restricted" icon={Lock}>
                Cooperative values are financial data. Ask the owner for permission to see them.
              </InlineAlert>
            </FormBlocked>
          )
        if (!ticket)
          return (
            <FormBlocked title={TITLE} closeTo={closeTo}>
              <InlineAlert tone="info" title="Needs a weighing ticket first">
                A cooperative value belongs to the trip’s weighing ticket. Add the ticket, then the value.
              </InlineAlert>
              {canWeigh && delivery.status !== 'cancelled' && (
                <ButtonLink to={paths.ticket(delivery.id)} variant="secondary" className="self-start">
                  Add ticket
                </ButtonLink>
              )}
            </FormBlocked>
          )
        if (!value && (delivery.status === 'cancelled' || !canEditMoney))
          return (
            <FormBlocked title={TITLE} closeTo={closeTo}>
              <InlineAlert tone="info" title="No amount reported yet">
                {delivery.status === 'cancelled' ? 'A cancelled trip takes no value.' : 'Entering amounts needs permission to edit financial data.'}
              </InlineAlert>
            </FormBlocked>
          )
        return <ValueForm key={value?.id ?? 'new'} delivery={delivery} data={data} campaign={campaign} ticket={ticket} value={value} />
      }}
    </DeliveryGate>
  )
}
