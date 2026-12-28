import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Check, Lock, Pencil, Smartphone } from 'lucide-react'
import ActionDock from '../../../components/shell/ActionDock'
import PageHeader from '../../../components/shell/PageHeader'
import { useCurrentCampaign } from '../../../components/shell/currentCampaignContext'
import { BottomSheet } from '../../../components/ui/BottomSheet'
import { Button, ButtonLink, IconButton } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { KeyValueList } from '../../../components/ui/KeyValueList'
import { ListRow } from '../../../components/ui/ListRow'
import { LoadingState } from '../../../components/ui/LoadingState'
import { DeliveryStatusTag, ValueClassificationTag } from '../../../components/ui/StatusTag'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { TextArea } from '../../../components/ui/TextArea'
import { useToast } from '../../../components/ui/toastContext'
import { useRemoveRecord, useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { formatDate, formatDateTime, formatEur, formatKg, formatPercent } from '../../../lib/format'
import type { Delivery, EvidenceFile } from '../../../mocks/types'
import { DetailSection, Missing } from '../components/DetailSection'
import { EvidenceList } from '../components/EvidenceList'
import { areaLabel, durationMismatch, originLabels, paths } from '../lib/deliveryData'
import { useDeliveryData, type DeliveryData } from '../lib/useDeliveryData'

const penaltyLabel = (value: boolean | null) => (value === null ? 'Not known' : value ? 'Included' : 'Not included')

/** UC-15 A3, FR-058(d): results entered before arrival wait for it, without counting and without "missing". */
function AwaitingArrival({ delivery }: { delivery: Delivery }) {
  if (delivery.status !== 'in_transport') return null
  return <p className="text-small text-muted">Waiting for arrival confirmation: not counted in totals yet.</p>
}

function CancelSheet({ delivery, open, onClose }: { delivery: Delivery; open: boolean; onClose: () => void }) {
  const save = useSaveRecord('deliveries')
  const { showToast } = useToast()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  function confirm() {
    if (!reason.trim()) {
      setError('Say why the delivery is cancelled, e.g. refused at the cooperative.')
      return
    }
    save.mutate(
      { ...delivery, status: 'cancelled', cancellationReason: reason.trim() },
      {
        onSuccess: (stored) => {
          const local = stored.sync === 'local'
          showToast(local ? 'Delivery cancelled on this phone' : 'Delivery cancelled', local ? { icon: Smartphone } : undefined)
          onClose()
        },
      },
    )
  }

  return (
    <BottomSheet
      open={open}
      onClose={save.isPending ? () => {} : onClose}
      title={`Cancel trip ${delivery.tripNumber}?`}
      description="The trip stays in the list as cancelled and stops counting towards totals. You can’t undo this; if the olives go again, register a new trip."
    >
      <div className="flex flex-col gap-3.5">
        <Field label="Reason" required error={error}>
          <TextArea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
        </Field>
        {save.isError && (
          <InlineAlert tone="err" role="alert">
            Couldn't cancel the delivery. Try again.
          </InlineAlert>
        )}
        <div className="flex flex-col gap-2.5">
          <Button variant="danger-solid" block loading={save.isPending} onClick={confirm}>
            Yes, cancel delivery
          </Button>
          <Button variant="tertiary" block disabled={save.isPending} onClick={onClose} data-autofocus>
            Keep trip
          </Button>
        </div>
      </div>
    </BottomSheet>
  )
}

function DeliveryDetail({ delivery, data }: { delivery: Delivery; data: DeliveryData }) {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { workspace } = useSession()
  const { campaigns } = useCurrentCampaign()
  const remove = useRemoveRecord('deliveries')
  const canRecord = usePermission('deliveries.record')
  const canCorrect = usePermission('deliveries.correct')
  const canWeigh = usePermission('weighing.record')
  const canViewMoney = usePermission('financial.view')
  const canEditMoney = usePermission('financial.edit')
  const canManageCampaigns = usePermission('campaigns.manage')
  const [sheet, setSheet] = useState<'cancel' | 'delete' | null>(null)

  const campaign = campaigns.find((c) => c.id === delivery.campaignId)
  const ticket = data.ticketByDelivery.get(delivery.id)
  const analysis = data.analysisByDelivery.get(delivery.id)
  const value = ticket ? data.valueByTicket.get(ticket.id) : undefined
  const cancelled = delivery.status === 'cancelled'
  const closed = campaign?.status === 'closed'
  const driver = data.workers.get(delivery.driverWorkerId)
  const evidence = [...(ticket?.evidenceIds ?? []), ...(analysis?.evidenceIds ?? []), ...(value?.evidenceIds ?? [])]
    .map((id) => data.files.get(id))
    .filter((f): f is EvidenceFile => f !== undefined)
  // Complete tickets and statements may print amounts (UC-16 A4): only financial readers open them.
  const analysisFiles = new Set(analysis?.evidenceIds ?? [])
  const visibleEvidence = canViewMoney ? evidence : evidence.filter((f) => analysisFiles.has(f.id))
  const hiddenEvidence = evidence.length - visibleEvidence.length
  const dependants = [ticket && 'a weighing ticket', analysis && 'an analysis', value && 'a cooperative value', evidence.length > 0 && 'evidence files'].filter(Boolean)
  const mismatch = ticket ? durationMismatch(ticket) : null
  const unknownSources = delivery.sources.filter((s) => s.knownKg === null).length

  function deleteTrip() {
    remove.mutate(delivery.id, {
      onSuccess: () => {
        showToast(`Trip ${delivery.tripNumber} deleted`)
        navigate(paths.list, { replace: true })
      },
    })
  }

  return (
    <>
      <PageHeader
        title={`Trip ${delivery.tripNumber}`}
        backTo={paths.list}
        backLabel="Back to deliveries"
        actions={
          canCorrect && !cancelled && !closed ? <IconButton icon={Pencil} label={`Edit trip ${delivery.tripNumber}`} onClick={() => navigate(paths.edit(delivery.id))} /> : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <DeliveryStatusTag status={delivery.status} />
        <SyncStamp state={delivery.sync} />
      </div>
      {campaign && <p className="-mt-1 text-small text-muted">{campaign.name}</p>}
      {delivery.sync === 'review' && (
        <InlineAlert tone="err" title="Needs review">
          The server could not accept the last change to this trip. Check it with the owner before changing it again.
        </InlineAlert>
      )}
      {delivery.status === 'in_transport' && (
        <InlineAlert tone="info" title="Not counted yet">
          The trip counts towards totals once you confirm its arrival.
        </InlineAlert>
      )}
      {cancelled && (
        <InlineAlert tone="info" title="Cancelled">
          {delivery.cancellationReason ?? 'No reason given.'} The trip stays in the list and does not count towards totals.
        </InlineAlert>
      )}

      <section aria-labelledby="sources-title" className="flex flex-col gap-2">
        <h2 id="sources-title" className="font-display text-[19px] leading-tight font-bold">
          Where the olives came from
        </h2>
        <Card flush>
          <ul className="divide-y divide-line">
            {delivery.sources.map((s, i) => (
              <li key={i}>
                <ListRow
                  title={areaLabel(s.area, data)}
                  meta={[s.variety, s.origin && originLabels[s.origin]].filter(Boolean).join(' · ') || undefined}
                  trailing={
                    s.knownKg !== null ? (
                      <span className="font-display text-[19px] font-bold text-azeitona-600 tabular">{formatKg(s.knownKg)}</span>
                    ) : (
                      <span className="text-small text-muted">Not yet known</span>
                    )
                  }
                />
              </li>
            ))}
          </ul>
        </Card>
        {delivery.sources.length > 1 && unknownSources > 0 && (
          <p className="text-caption text-muted">Mixed load: unknown kilos stay unallocated between the sources.</p>
        )}
      </section>

      <section aria-labelledby="transport-title" className="flex flex-col gap-2">
        <h2 id="transport-title" className="font-display text-[19px] leading-tight font-bold">
          Transport
        </h2>
        <KeyValueList
          items={[
            { label: 'Departure', value: formatDateTime(delivery.departedAt, workspace.timezone) },
            { label: 'Arrival', value: delivery.arrivedAt ? formatDateTime(delivery.arrivedAt, workspace.timezone) : cancelled ? 'Did not arrive' : 'Not yet arrived' },
            { label: 'Driver', value: driver ? `${driver.fullName}${driver.active ? '' : ' (inactive)'}` : 'Unknown driver' },
            { label: 'Vehicle', value: delivery.vehicle },
            { label: 'Destination', value: delivery.destination },
            { label: 'Transport document', value: delivery.transportDocumentRef ?? 'None' },
            { label: 'Last saved', value: formatDateTime(delivery.updatedAt, workspace.timezone) },
          ]}
        />
        <p className="text-caption text-muted">Departure and arrival are the times of the trip; “last saved” is when it was entered or changed.</p>
      </section>

      <DetailSection
        title="Weighing ticket"
        sync={ticket?.sync}
        action={
          ticket ? (
            <ButtonLink to={paths.ticket(delivery.id)} variant="secondary" size="sm">
              Open ticket
            </ButtonLink>
          ) : (
            canWeigh &&
            !cancelled && (
              <ButtonLink to={paths.ticket(delivery.id)} variant="secondary" size="sm">
                Add ticket
              </ButtonLink>
            )
          )
        }
      >
        {ticket ? (
          <>
            <KeyValueList
              items={[
                { label: 'Reference', value: ticket.reference ?? 'Not yet known' },
                { label: 'Ticket date', value: ticket.ticketDate ? formatDate(ticket.ticketDate) : 'Not yet known' },
                {
                  label: 'Assigned (KILOS ASIGNADOS)',
                  value:
                    ticket.assignedKg !== null ? (
                      <span className="font-display text-[19px] text-azeitona-600 tabular">{formatKg(ticket.assignedKg)}</span>
                    ) : (
                      'Not yet known'
                    ),
                },
                { label: 'Total (KILOS TOTALES)', value: ticket.totalKg !== null ? formatKg(ticket.totalKg) : 'Not yet known' },
                { label: 'Sharecrop (MEDIANERIA)', value: ticket.sharecropPct !== null ? formatPercent(ticket.sharecropPct) : 'Not yet known' },
                { label: 'Penalty', value: penaltyLabel(ticket.penaltyIncluded) },
              ]}
            />
            {mismatch !== null && (
              <InlineAlert tone="warn" title="Duration to check">
                Printed duration {ticket.printedDurationSec} s, start to end {mismatch} s. Both are kept as reported.
              </InlineAlert>
            )}
            <AwaitingArrival delivery={delivery} />
          </>
        ) : (
          <Missing>{cancelled ? 'No ticket. Cancelled trips take no ticket.' : 'Not yet received.'}</Missing>
        )}
      </DetailSection>

      <DetailSection
        title="Analysis"
        sync={analysis?.sync}
        action={
          analysis ? (
            <ButtonLink to={paths.analysis(delivery.id)} variant="secondary" size="sm">
              Open analysis
            </ButtonLink>
          ) : (
            canWeigh &&
            !cancelled && (
              <ButtonLink to={paths.analysis(delivery.id)} variant="secondary" size="sm">
                Add analysis
              </ButtonLink>
            )
          )
        }
      >
        {analysis ? (
          <>
            <KeyValueList
              items={[
                { label: 'Yield', value: analysis.yieldPct !== null ? formatPercent(analysis.yieldPct) : 'Not yet known' },
                { label: 'Analysis date', value: analysis.analysisDate ? formatDate(analysis.analysisDate) : 'Not yet known' },
                { label: 'Reference', value: analysis.reference ?? 'Not yet known' },
                { label: 'Entity', value: analysis.entity ?? 'Not yet known' },
              ]}
            />
            {analysis.yieldPct !== null && ticket?.assignedKg == null && (
              <p className="text-small text-muted">The yield is not used in the average until the ticket has an assigned weight.</p>
            )}
            <AwaitingArrival delivery={delivery} />
          </>
        ) : (
          <Missing>{cancelled ? 'No analysis. Cancelled trips take no analysis.' : 'Not yet received.'}</Missing>
        )}
      </DetailSection>

      <DetailSection
        title="Cooperative value"
        sync={canViewMoney ? value?.sync : undefined}
        action={
          canViewMoney &&
          ticket &&
          (value || (canEditMoney && !cancelled)) && (
            <ButtonLink to={paths.value(delivery.id)} variant="secondary" size="sm">
              {value ? 'Open value' : 'Add value'}
            </ButtonLink>
          )
        }
      >
        {!canViewMoney ? (
          <p className="flex items-start gap-2 text-muted">
            <Lock aria-hidden="true" className="mt-1 size-4 shrink-0" />
            Amounts are hidden: you don’t have permission to see financial data.
          </p>
        ) : !ticket ? (
          <Missing>{cancelled ? 'No value. Cancelled trips take no value.' : 'Not yet received. A value needs the weighing ticket first.'}</Missing>
        ) : !value ? (
          <Missing>Not yet received.</Missing>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {value.amountEur !== null ? (
                <span className="font-display text-[26px] leading-tight font-bold tabular">{formatEur(value.amountEur)}</span>
              ) : (
                <span className="text-muted">No amount reported yet</span>
              )}
              <ValueClassificationTag status={value.classification} />
            </div>
            <p className="text-small text-muted">
              {value.reportedDate ? `Reported ${formatDate(value.reportedDate)}` : 'Reporting date not yet known'}
              {value.sourceRef && ` · ${value.sourceRef}`}
            </p>
            <AwaitingArrival delivery={delivery} />
          </>
        )}
      </DetailSection>

      {evidence.length > 0 && (
        <section aria-labelledby="evidence-title" className="flex flex-col gap-2">
          <h2 id="evidence-title" className="font-display text-[19px] leading-tight font-bold">
            Evidence files
          </h2>
          {visibleEvidence.length > 0 && <EvidenceList files={visibleEvidence} canRetry={canWeigh || canEditMoney} />}
          {hiddenEvidence > 0 && (
            <p className="flex items-start gap-2 text-small text-muted">
              <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {hiddenEvidence === 1 ? '1 ticket or statement file is' : `${hiddenEvidence} ticket or statement files are`} attached. They can show
              amounts, so opening them needs permission to see financial data.
            </p>
          )}
        </section>
      )}

      {canCorrect && !cancelled && (
        <section aria-labelledby="correct-title" className="flex flex-col gap-2.5 pt-2">
          <h2 id="correct-title" className="font-display text-[19px] leading-tight font-bold">
            Correct this trip
          </h2>
          {closed ? (
            <>
              <InlineAlert tone="warn" title="Campaign is closed">
                Reopen {campaign?.name} before cancelling or deleting this trip.
                {!canManageCampaigns && ' Ask the owner to reopen it.'}
              </InlineAlert>
              {canManageCampaigns && campaign && (
                <ButtonLink to={paths.reopenCampaign(campaign.id)} variant="secondary" className="self-start">
                  Reopen campaign
                </ButtonLink>
              )}
            </>
          ) : (
            <>
              <p className="text-small text-muted">Cancel a trip that was interrupted, refused or entered by mistake. It stays in the list.</p>
              <Button variant="danger" className="self-start" onClick={() => setSheet('cancel')}>
                Cancel delivery
              </Button>
              <Button variant="danger" className="self-start" disabled={dependants.length > 0} onClick={() => setSheet('delete')}>
                Delete trip
              </Button>
              {dependants.length > 0 && (
                <p className="text-small text-muted">Can’t delete: the trip has {dependants.join(', ')}. Cancel it instead.</p>
              )}
            </>
          )}
        </section>
      )}

      {delivery.status === 'in_transport' && canRecord && (
        <ActionDock>
          <ButtonLink to={paths.arrival(delivery.id)} size="lg" block icon={Check}>
            Confirm arrival
          </ButtonLink>
        </ActionDock>
      )}

      <CancelSheet key={sheet === 'cancel' ? 'open' : 'closed'} delivery={delivery} open={sheet === 'cancel'} onClose={() => setSheet(null)} />
      <ConfirmSheet
        open={sheet === 'delete'}
        title={`Delete trip ${delivery.tripNumber}?`}
        consequence="The trip and its sources are removed for good. This can’t be undone."
        confirmLabel="Yes, delete trip"
        cancelLabel="Keep trip"
        destructive
        busy={remove.isPending}
        onConfirm={deleteTrip}
        onCancel={() => setSheet(null)}
      />
    </>
  )
}

export default function DeliveryDetailPage() {
  const { deliveryId } = useParams()
  const { data, isLoading, isError, refetch } = useDeliveryData()
  const delivery = data.deliveries.find((d) => d.id === deliveryId)

  if (isLoading || isError || !delivery) {
    return (
      <>
        <PageHeader title="Trip" backTo={paths.list} backLabel="Back to deliveries" />
        {isLoading ? (
          <LoadingState label="Loading trip…" rows={2} />
        ) : isError ? (
          <ErrorState title="Couldn't load this trip" action={<Button onClick={refetch}>Try again</Button>}>
            Check the connection and try again. Entries saved on this phone are safe.
          </ErrorState>
        ) : (
          <ErrorState title="Trip not found" action={<ButtonLink to={paths.list}>Back to deliveries</ButtonLink>}>
            It may have been deleted on another phone.
          </ErrorState>
        )}
      </>
    )
  }

  return <DeliveryDetail delivery={delivery} data={data} />
}
