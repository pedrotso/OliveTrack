import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { Archive, ArchiveRestore, Check, Pencil, Play, Smartphone, Trash2, Unlock } from 'lucide-react'
import ActionDock from '../../../components/shell/ActionDock'
import PageHeader from '../../../components/shell/PageHeader'
import ScreenTitle from '../../../components/shell/ScreenTitle'
import { useCurrentCampaign } from '../../../components/shell/currentCampaignContext'
import { Button, ButtonLink, IconButton } from '../../../components/ui/Button'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { KeyValueList } from '../../../components/ui/KeyValueList'
import { Stat } from '../../../components/ui/Stat'
import { CampaignStatusTag } from '../../../components/ui/StatusTag'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { useToast } from '../../../components/ui/toastContext'
import { useList, useRemoveRecord, useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { formatDate } from '../../../lib/format'
import type { Campaign } from '../../../mocks/types'
import { CampaignLoadGate } from '../components/CampaignNotice'
import { CoverageList } from '../components/CoverageList'
import { campaignDependents, campaignTotals, dependentTotal, describeDependents, type Names } from '../lib/campaignRules'
import type { CampaignNoticeState } from '../lib/notice'
import { useCampaignData } from '../lib/useCampaignData'

const noticeText: Record<NonNullable<CampaignNoticeState['notice']>, string> = {
  created: 'Campaign created as Planned.',
  started: 'Campaign started.',
  reopened: 'Campaign reopened.',
}

function SyncNote({ campaign }: { campaign: Campaign }) {
  if (campaign.sync === 'accepted') return null
  if (campaign.sync === 'review') {
    return (
      <InlineAlert tone="warn" title="Needs review">
        The server could not accept the last change to this campaign as it is. The owner resolves it; nothing was lost.
      </InlineAlert>
    )
  }
  const startPending = campaign.status === 'in_progress'
  return (
    <InlineAlert tone="info" icon={Smartphone} title={campaign.sync === 'local' ? 'Saved on this phone' : 'Sending'}>
      {startPending
        ? 'The start becomes official when the server accepts it. If another phone started the same area first, this start is kept for review.'
        : 'The latest change becomes official when the server accepts it.'}
    </InlineAlert>
  )
}

function Totals({ campaign }: { campaign: Campaign }) {
  const deliveries = useList('deliveries')
  const tickets = useList('tickets')
  if (deliveries.isLoading || tickets.isLoading) {
    return <p className="text-small text-muted" role="status">Loading delivery totals…</p>
  }
  if (deliveries.isError || tickets.isError) {
    return <InlineAlert tone="err" title="Couldn't load delivery totals">Try again later. The campaign itself is shown.</InlineAlert>
  }
  const totals = campaignTotals(campaign.id, deliveries.data ?? [], tickets.data ?? [])
  const notes: string[] = ['Only delivered trips count; trips in transport or cancelled do not.']
  if (totals.missingWeight > 0) {
    notes.push(
      totals.missingWeight === 1
        ? '1 delivered trip has no assigned weight on its ticket yet.'
        : `${totals.missingWeight} delivered trips have no assigned weight on their tickets yet.`,
    )
  }
  if (totals.notAccepted > 0) {
    notes.push(
      `Provisional: ${totals.notAccepted} counted ${totals.notAccepted === 1 ? 'trip is' : 'trips are'} not accepted by the server yet.`,
    )
  }
  return (
    <section aria-label="Delivery totals" className="flex flex-col gap-2">
      <div className="grid grid-cols-1 gap-3 min-[300px]:grid-cols-2">
        <Stat value={totals.counted} caption="Deliveries counted" />
        <Stat value={totals.assignedKg} caption="kg assigned" tone="harvest" />
      </div>
      <ul className="flex flex-col gap-0.5 text-small text-muted">
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </section>
  )
}

function ManageSection({ campaign, names }: { campaign: Campaign; names: Names }) {
  const { online } = useSession()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const save = useSaveRecord('campaigns')
  const remove = useRemoveRecord('campaigns')
  const workPeriods = useList('workPeriods')
  const plans = useList('plans')
  const deliveries = useList('deliveries')
  const [sheet, setSheet] = useState<'archive' | 'delete' | null>(null)

  const dependentsLoading = workPeriods.isLoading || plans.isLoading || deliveries.isLoading
  const dependents = campaignDependents(campaign.id, { workPeriods: workPeriods.data, plans: plans.data, deliveries: deliveries.data })
  const canDelete = campaign.status === 'planned' && !dependentsLoading && dependentTotal(dependents) === 0

  async function setArchived(archived: boolean) {
    await save.mutateAsync({ ...campaign, archived })
    setSheet(null)
    showToast(archived ? 'Campaign archived' : 'Campaign restored')
  }

  async function deleteCampaign() {
    await remove.mutateAsync(campaign.id)
    setSheet(null)
    showToast('Campaign deleted')
    navigate('/app/campaigns', { replace: true })
  }

  let deleteReason: string | null = null
  if (campaign.status !== 'planned') deleteReason = 'Only planned campaigns can be deleted. Archive it to hide it from the usual lists.'
  else if (!dependentsLoading && dependentTotal(dependents) > 0)
    deleteReason = `It can't be deleted: ${describeDependents(dependents)} belong to it. Archive it instead.`

  return (
    <section aria-labelledby="campaign-manage" className="flex flex-col gap-2.5">
      <h3 id="campaign-manage" className="font-display text-section font-bold">
        Manage
      </h3>
      {!online && <p className="text-small text-muted">Archiving and deleting need a connection.</p>}
      <div className="flex flex-wrap gap-2.5">
        {campaign.archived ? (
          <Button variant="secondary" icon={ArchiveRestore} disabled={!online} loading={save.isPending} onClick={() => void setArchived(false)}>
            Restore campaign
          </Button>
        ) : (
          <Button variant="secondary" icon={Archive} disabled={!online} onClick={() => setSheet('archive')}>
            Archive campaign
          </Button>
        )}
        {canDelete && (
          <Button variant="danger" icon={Trash2} disabled={!online} onClick={() => setSheet('delete')}>
            Delete campaign
          </Button>
        )}
      </div>
      {deleteReason && <p className="text-small text-muted">{deleteReason}</p>}

      <ConfirmSheet
        open={sheet === 'archive'}
        title={`Archive ${campaign.name}?`}
        consequence={
          campaign.status === 'in_progress'
            ? 'It is hidden from the usual lists but stays In progress and keeps its coverage. You can restore it at any time.'
            : `It is hidden from the usual lists and stays ${campaign.status === 'planned' ? 'Planned' : 'Closed'}. You can restore it at any time.`
        }
        confirmLabel="Yes, archive campaign"
        cancelLabel="Keep visible"
        busy={save.isPending}
        onConfirm={() => void setArchived(true)}
        onCancel={() => setSheet(null)}
      />
      <ConfirmSheet
        open={sheet === 'delete'}
        title={`Delete ${campaign.name}?`}
        consequence={`The planned campaign and its coverage (${campaign.coverage.map((c) => names.property(c.propertyId)).join(', ')}) are removed. Properties and parcels are kept. You can't undo this.`}
        confirmLabel="Yes, delete campaign"
        cancelLabel="Keep campaign"
        destructive
        busy={remove.isPending}
        onConfirm={() => void deleteCampaign()}
        onCancel={() => setSheet(null)}
      />
    </section>
  )
}

function LifecycleDock({ campaign, canManage }: { campaign: Campaign; canManage: boolean }) {
  const navigate = useNavigate()
  const { setCampaignId } = useCurrentCampaign()
  const base = `/app/campaigns/${campaign.id}`

  if (campaign.status === 'in_progress') {
    const openToday = () => {
      if (!campaign.archived) setCampaignId(campaign.id)
      navigate('/app')
    }
    return (
      <ActionDock split={canManage}>
        {canManage && (
          // Short label as in the approved mockup, so both buttons fit on one line at 360 px.
          <ButtonLink to={`${base}/close`} variant="tertiary" size="lg" aria-label="Close campaign">
            Close
          </ButtonLink>
        )}
        <Button size="lg" onClick={openToday}>
          Open today's work
        </Button>
      </ActionDock>
    )
  }
  if (!canManage) return null
  if (campaign.status === 'planned') {
    return (
      <ActionDock>
        <ButtonLink to={`${base}/start`} size="lg" icon={Play} block>
          Start campaign
        </ButtonLink>
      </ActionDock>
    )
  }
  return (
    <ActionDock>
      <ButtonLink to={`${base}/close`} variant="secondary" size="lg" icon={Unlock} block>
        Reopen campaign
      </ButtonLink>
    </ActionDock>
  )
}

function CurrentControl({ campaign }: { campaign: Campaign }) {
  const { campaign: current, setCampaignId } = useCurrentCampaign()
  const { showToast } = useToast()
  if (campaign.archived) return <p className="text-small text-muted">Archived campaigns can't be the current campaign.</p>
  if (current?.id === campaign.id) {
    return (
      <p className="inline-flex items-center gap-1.5 text-small font-bold text-olival-700">
        <Check aria-hidden="true" className="size-5" />
        This is the current campaign
      </p>
    )
  }
  return (
    <div>
      <Button
        variant="tertiary"
        size="sm"
        className="-ml-2.5"
        onClick={() => {
          setCampaignId(campaign.id)
          showToast(`${campaign.name} is now the current campaign`)
        }}
      >
        Make current campaign
      </Button>
    </div>
  )
}

function JustSavedNotice({ campaign, notice }: { campaign: Campaign; notice: NonNullable<CampaignNoticeState['notice']> }) {
  const { campaign: current, setCampaignId } = useCurrentCampaign()
  const [dismissed, setDismissed] = useState(false)
  if (dismissed || current?.id === campaign.id || campaign.archived) return null
  return (
    <InlineAlert tone="ok" title={noticeText[notice]}>
      <p>Make it the current campaign, so Today, Plan and Deliveries show it?</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => {
            setCampaignId(campaign.id)
            setDismissed(true)
          }}
        >
          Make current
        </Button>
        <Button size="sm" variant="tertiary" onClick={() => setDismissed(true)}>
          Not now
        </Button>
      </div>
    </InlineAlert>
  )
}

export default function CampaignDetailPage() {
  const { campaignId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { visible, names, isLoading, isError, refetch } = useCampaignData()
  const canManage = usePermission('campaigns.manage')
  const campaign = visible.find((c) => c.id === campaignId)
  const notice = (location.state as CampaignNoticeState | null)?.notice

  return (
    <>
      <PageHeader
        title="Campaign"
        backTo="/app/campaigns"
        actions={
          canManage && campaign ? (
            <IconButton icon={Pencil} label="Edit campaign" onClick={() => navigate(`/app/campaigns/${campaign.id}/edit`)} />
          ) : undefined
        }
      />
      <CampaignLoadGate isLoading={isLoading} isError={isError} found={Boolean(campaign)} onRetry={refetch}>
        {campaign && (
          <>
            {notice && <JustSavedNotice campaign={campaign} notice={notice} />}
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <CampaignStatusTag status={campaign.status} />
                {campaign.archived && <span className="text-small font-bold text-muted">Archived</span>}
                <SyncStamp state={campaign.sync} className="ml-auto" />
              </div>
              <ScreenTitle level={2} title={campaign.name} />
              <CurrentControl campaign={campaign} />
            </div>
            <SyncNote campaign={campaign} />
            <KeyValueList
              items={[
                { label: 'Planned start', value: formatDate(campaign.plannedStart) },
                { label: 'Actual start', value: campaign.actualStart ? formatDate(campaign.actualStart) : 'Not started' },
                { label: 'Planned end', value: campaign.plannedEnd ? formatDate(campaign.plannedEnd) : 'Not set' },
                { label: 'Actual end', value: campaign.actualEnd ? formatDate(campaign.actualEnd) : 'Not closed' },
              ]}
            />
            <Totals campaign={campaign} />
            <section aria-labelledby="campaign-coverage" className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 id="campaign-coverage" className="font-display text-section font-bold">
                  Coverage
                </h3>
                {canManage && campaign.status !== 'closed' && (
                  <ButtonLink to={`/app/campaigns/${campaign.id}/edit`} variant="tertiary" aria-label="Change coverage">
                    Change
                  </ButtonLink>
                )}
              </div>
              <CoverageList coverage={campaign.coverage} names={names} linked />
              {campaign.status === 'closed' && canManage && (
                <p className="text-small text-muted">Reopen the campaign to change its coverage.</p>
              )}
            </section>
            {canManage && <ManageSection campaign={campaign} names={names} />}
            <LifecycleDock campaign={campaign} canManage={canManage} />
          </>
        )}
      </CampaignLoadGate>
    </>
  )
}
