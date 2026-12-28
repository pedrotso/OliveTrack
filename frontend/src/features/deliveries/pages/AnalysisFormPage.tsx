import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Smartphone } from 'lucide-react'
import FormScreen from '../../../components/shell/FormScreen'
import { ButtonLink } from '../../../components/ui/Button'
import { DateInput } from '../../../components/ui/DateInput'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { NumberInput } from '../../../components/ui/NumberInput'
import { TextInput } from '../../../components/ui/TextInput'
import { useToast } from '../../../components/ui/toastContext'
import { useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { formatKg } from '../../../lib/format'
import { newId } from '../../../lib/ids'
import type { Analysis, Campaign, Delivery, EvidenceFile } from '../../../mocks/types'
import { DeliveryGate } from '../components/DeliveryGate'
import { EvidenceField } from '../components/EvidenceField'
import { FormBlocked, FormFooter } from '../components/FormStates'
import { paths } from '../lib/deliveryData'
import type { DeliveryData } from '../lib/useDeliveryData'
import { useSaveEvidence } from '../lib/useSaveEvidence'

const TITLE = 'Analysis'

function AssignedWeight({ delivery, data }: { delivery: Delivery; data: DeliveryData }) {
  const ticket = data.ticketByDelivery.get(delivery.id)
  if (ticket?.assignedKg != null)
    return (
      <div className="rounded-card border border-line bg-surface px-3 py-2.5">
        <p className="text-caption text-muted">Assigned weight</p>
        <p className="font-display text-[26px] leading-tight font-bold text-azeitona-600 tabular">{formatKg(ticket.assignedKg)}</p>
        <p className="text-caption text-muted">Weight comes from the ticket. Change it there.</p>
      </div>
    )
  return (
    <InlineAlert tone="warn" title={ticket ? 'The ticket has no assigned weight yet' : 'No weighing ticket yet'}>
      The yield is kept, but it is left out of the campaign average until the ticket has an assigned weight.{' '}
      {ticket && 'Open the ticket to complete it.'}
    </InlineAlert>
  )
}

function AnalysisForm({ delivery, data, campaign, analysis }: { delivery: Delivery; data: DeliveryData; campaign: Campaign | undefined; analysis: Analysis | undefined }) {
  const navigate = useNavigate()
  const { workspace } = useSession()
  const readOnly = !usePermission('weighing.record')
  const save = useSaveRecord('analyses')
  const saveEvidence = useSaveEvidence()
  const { showToast } = useToast()

  const [reference, setReference] = useState(analysis?.reference ?? '')
  const [entity, setEntity] = useState(analysis?.entity ?? '')
  const [analysisDate, setAnalysisDate] = useState(analysis?.analysisDate ?? '')
  const [yieldPct, setYieldPct] = useState(analysis?.yieldPct ?? null)
  const [evidence, setEvidence] = useState<EvidenceFile[]>(() =>
    (analysis?.evidenceIds ?? []).map((id) => data.files.get(id)).filter((f): f is EvidenceFile => f !== undefined),
  )
  const [error, setError] = useState<string | null>(null)
  const closeTo = paths.detail(delivery.id)
  const ticket = data.ticketByDelivery.get(delivery.id)
  const isNew = (id: string) => !data.files.has(id)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const problem =
      yieldPct === null ? null : yieldPct <= 0 ? 'Leave the yield empty if it is not known yet; 0 % is not a result.' : yieldPct > 100 ? 'Enter a percentage up to 100.' : null
    setError(problem)
    if (problem) return
    try {
      const evidenceIds = await saveEvidence.mutateAsync({ files: evidence, isNew })
      const stored = await save.mutateAsync({
        id: analysis?.id ?? newId(),
        workspaceId: workspace.id,
        revision: analysis?.revision ?? 0,
        sync: 'local',
        updatedAt: new Date().toISOString(),
        deliveryId: delivery.id,
        reference: reference.trim() || null,
        entity: entity.trim() || null,
        analysisDate: analysisDate || null,
        yieldPct,
        evidenceIds,
      })
      const local = stored.sync === 'local'
      showToast(local ? 'Analysis saved on this phone' : 'Analysis saved', local ? { icon: Smartphone } : undefined)
      navigate(closeTo, { replace: true })
    } catch {
      // Reported below; the entries stay in the form.
    }
  }

  return (
    <FormScreen
      title={`${TITLE} · trip ${delivery.tripNumber}`}
      closeTo={closeTo}
      onSubmit={readOnly ? undefined : submit}
      noValidate
      footer={<FormFooter closeTo={closeTo} readOnly={readOnly} saving={save.isPending || saveEvidence.isPending} saveLabel="Save analysis" />}
    >
      {readOnly && (
        <InlineAlert tone="info" title="View only">
          Adding or changing analyses needs permission to record weighing.
        </InlineAlert>
      )}
      {!readOnly && campaign?.status === 'closed' && (
        <InlineAlert tone="info" title="Campaign is closed">
          You can still add or correct the analysis of this trip without reopening the campaign.
        </InlineAlert>
      )}
      {delivery.status === 'in_transport' && (
        <InlineAlert tone="info" title="Trip still in transport">
          The result is kept with the trip and counts once the arrival is confirmed.
        </InlineAlert>
      )}
      {(save.isError || saveEvidence.isError) && (
        <InlineAlert tone="err" role="alert" title="Couldn't save the analysis">
          Your entries are still here. Try again.
        </InlineAlert>
      )}

      <Field label="Yield" hint="Oil yield reported by the laboratory. Leave empty if not known yet." error={error}>
        <NumberInput value={yieldPct} onChange={setYieldPct} unit="%" decimals={2} disabled={readOnly} />
      </Field>
      <AssignedWeight delivery={delivery} data={data} />
      {!ticket && !readOnly && (
        <ButtonLink to={paths.ticket(delivery.id)} variant="tertiary" className="self-start">
          Add the ticket
        </ButtonLink>
      )}
      <Field label="Analysis reference">
        <TextInput value={reference} onChange={(e) => setReference(e.target.value)} disabled={readOnly} autoComplete="off" />
      </Field>
      <Field label="Entity" hint="Laboratory or cooperative that did the analysis.">
        <TextInput value={entity} onChange={(e) => setEntity(e.target.value)} disabled={readOnly} autoComplete="off" />
      </Field>
      <Field label="Analysis date" hint="The date on the result, not the day you enter it.">
        <DateInput value={analysisDate} onChange={setAnalysisDate} disabled={readOnly} />
      </Field>
      <EvidenceField value={evidence} onChange={setEvidence} isNew={isNew} disabled={readOnly} />
    </FormScreen>
  )
}

export default function AnalysisFormPage() {
  const canWeigh = usePermission('weighing.record')
  return (
    <DeliveryGate title={TITLE}>
      {({ delivery, data, campaign }) => {
        const analysis = data.analysisByDelivery.get(delivery.id)
        const closeTo = paths.detail(delivery.id)
        if (!analysis && delivery.status === 'cancelled')
          return (
            <FormBlocked title={TITLE} closeTo={closeTo}>
              <InlineAlert tone="info" title="This trip was cancelled">
                A cancelled trip takes no analysis.
              </InlineAlert>
            </FormBlocked>
          )
        if (!analysis && !canWeigh)
          return (
            <FormBlocked title={TITLE} closeTo={closeTo}>
              <InlineAlert tone="info" title="No analysis yet">
                Adding an analysis needs permission to record weighing.
              </InlineAlert>
            </FormBlocked>
          )
        return <AnalysisForm key={analysis?.id ?? 'new'} delivery={delivery} data={data} campaign={campaign} analysis={analysis} />
      }}
    </DeliveryGate>
  )
}
