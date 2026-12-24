import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { CloudOff, Lock, Unlock } from 'lucide-react'
import ActionDock from '../../../components/shell/ActionDock'
import PageHeader from '../../../components/shell/PageHeader'
import ScreenTitle from '../../../components/shell/ScreenTitle'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { DateInput } from '../../../components/ui/DateInput'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { KeyValueList } from '../../../components/ui/KeyValueList'
import { CampaignStatusTag } from '../../../components/ui/StatusTag'
import { useToast } from '../../../components/ui/toastContext'
import { useList, useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { formatDate } from '../../../lib/format'
import type { Campaign } from '../../../mocks/types'
import { CampaignLoadGate, NoCampaignPermission } from '../components/CampaignNotice'
import { CoverageList } from '../components/CoverageList'
import { describeConflict, executionConflicts, lastActivityDate, todayIn, type Names } from '../lib/campaignRules'
import type { CampaignNoticeState } from '../lib/notice'
import { useCampaignData } from '../lib/useCampaignData'

function OfflineNotice({ action }: { action: string }) {
  return (
    <InlineAlert tone="warn" icon={CloudOff} title="Needs a connection">
      The server checks the campaign's records before it can {action}. Try again when you are back online.
    </InlineAlert>
  )
}

function CloseForm({ campaign }: { campaign: Campaign }) {
  const navigate = useNavigate()
  const { workspace, online } = useSession()
  const { showToast } = useToast()
  const save = useSaveRecord('campaigns')
  const workPeriods = useList('workPeriods')
  const deliveries = useList('deliveries')
  const today = todayIn(workspace.timezone)
  const [actualEnd, setActualEnd] = useState(today)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  const activityLoaded = Boolean(workPeriods.data && deliveries.data)
  const ownPeriods = (workPeriods.data ?? []).filter((w) => w.campaignId === campaign.id)
  const ownTrips = (deliveries.data ?? []).filter((d) => d.campaignId === campaign.id)
  const openPeriods = ownPeriods.filter((w) => w.end === null).length
  const inTransport = ownTrips.filter((d) => d.status === 'in_transport').length
  const lastActivity = lastActivityDate(campaign.id, workPeriods.data ?? [], deliveries.data ?? [])

  function review() {
    let message: string | null = null
    if (!actualEnd) message = 'Enter the date harvesting ended.'
    else if (campaign.actualStart && actualEnd < campaign.actualStart)
      message = `The actual end can't be before the actual start (${formatDate(campaign.actualStart)}).`
    else if (actualEnd > today) message = `The actual end can't be later than today (${formatDate(today)}).`
    else if (!activityLoaded) message = "Still checking this campaign's work and trips. Try again in a moment."
    else if (lastActivity && actualEnd < lastActivity)
      message = `Work or trips are recorded up to ${formatDate(lastActivity)}. Choose that date or later, or correct those records first.`
    setError(message)
    if (message) requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
    else setConfirming(true)
  }

  async function close() {
    await save.mutateAsync({ ...campaign, status: 'closed', actualEnd })
    setConfirming(false)
    showToast('Campaign closed')
    navigate(`/app/campaigns/${campaign.id}`, { replace: true })
  }

  return (
    <>
      {!online && <OfflineNotice action="close" />}
      <Field
        label="Actual end date"
        required
        error={error}
        hint={`The day harvesting really ended. Actual start: ${formatDate(campaign.actualStart)}. Not later than today.`}
      >
        <DateInput
          value={actualEnd}
          min={campaign.actualStart ?? undefined}
          max={today}
          onChange={(value) => {
            setActualEnd(value)
            if (error) setError(null)
          }}
        />
      </Field>

      {(openPeriods > 0 || inTransport > 0) && (
        <InlineAlert tone="warn" title="Check these before closing">
          <ul className="list-disc pl-5">
            {openPeriods > 0 && (
              <li>
                {openPeriods} work {openPeriods === 1 ? 'period is' : 'periods are'} still open. End them in Today so
                the hours count.
              </li>
            )}
            {inTransport > 0 && (
              <li>
                {inTransport} {inTransport === 1 ? 'trip is' : 'trips are'} still in transport. Confirm the arrival or
                cancel {inTransport === 1 ? 'it' : 'them'} in Deliveries.
              </li>
            )}
          </ul>
        </InlineAlert>
      )}

      <section aria-labelledby="close-meaning" className="flex flex-col gap-2">
        <h3 id="close-meaning" className="font-display text-section font-bold">
          What closing means
        </h3>
        <ul className="flex list-disc flex-col gap-1.5 pl-5">
          <li>New work and new trips for this campaign are rejected.</li>
          <li>Weighing tickets, analyses and cooperative values of existing trips can still be added or corrected later.</li>
          <li>Correcting confirmed work, trips or coverage needs the campaign reopened first.</li>
          <li>All records are kept. Its areas are free for another campaign to start.</li>
        </ul>
      </section>

      <ActionDock>
        <Button size="lg" icon={Lock} block disabled={!online} onClick={review}>
          Close campaign
        </Button>
      </ActionDock>

      <ConfirmSheet
        open={confirming}
        title={`Close ${campaign.name}?`}
        consequence={`It changes from In progress to Closed with actual end ${formatDate(actualEnd)}. New work and trips are rejected. You can reopen it later if something needs correcting.`}
        confirmLabel="Yes, close campaign"
        cancelLabel="Keep in progress"
        busy={save.isPending}
        onConfirm={() => void close()}
        onCancel={() => setConfirming(false)}
      />
    </>
  )
}

function ReopenForm({ campaign, all, names }: { campaign: Campaign; all: Campaign[]; names: Names }) {
  const navigate = useNavigate()
  const { online } = useSession()
  const { showToast } = useToast()
  const save = useSaveRecord('campaigns')
  const [confirming, setConfirming] = useState(false)
  const conflicts = executionConflicts(campaign.id, campaign.coverage, all)

  async function reopen() {
    await save.mutateAsync({ ...campaign, status: 'in_progress', actualEnd: null })
    setConfirming(false)
    showToast('Campaign reopened')
    const state: CampaignNoticeState = { notice: 'reopened' }
    navigate(`/app/campaigns/${campaign.id}`, { replace: true, state })
  }

  return (
    <>
      {!online && <OfflineNotice action="reopen" />}
      <KeyValueList
        items={[
          { label: 'Actual start', value: formatDate(campaign.actualStart) },
          { label: 'Actual end', value: campaign.actualEnd ? formatDate(campaign.actualEnd) : 'Not closed' },
        ]}
      />
      <p className="text-small text-muted">
        Reopening returns the campaign to In progress so work, trips, coverage or dates can be corrected. All records are
        kept. The actual end date is cleared and confirmed again when you close it.
      </p>
      <section aria-labelledby="reopen-coverage" className="flex flex-col gap-2.5">
        <h3 id="reopen-coverage" className="font-display text-section font-bold">
          Coverage
        </h3>
        <CoverageList coverage={campaign.coverage} names={names} />
      </section>
      {conflicts.length > 0 && (
        <InlineAlert tone="err" title="This campaign can't be reopened now">
          <p>{conflicts.map((c) => describeConflict(c, names)).join(' ')}</p>
          <p className="mt-1">An area can be in progress in only one campaign. Close the other campaign first.</p>
        </InlineAlert>
      )}
      <ActionDock>
        <Button size="lg" icon={Unlock} block disabled={!online || conflicts.length > 0} onClick={() => setConfirming(true)}>
          Reopen campaign
        </Button>
      </ActionDock>
      <ConfirmSheet
        open={confirming}
        title={`Reopen ${campaign.name}?`}
        consequence="It changes from Closed to In progress and its areas are reserved for it again. Its actual end date is cleared until you close it again."
        confirmLabel="Yes, reopen campaign"
        cancelLabel="Keep closed"
        busy={save.isPending}
        onConfirm={() => void reopen()}
        onCancel={() => setConfirming(false)}
      />
    </>
  )
}

export default function CampaignClosePage() {
  const { campaignId } = useParams()
  const canManage = usePermission('campaigns.manage')
  const { all, visible, names, isLoading, isError, refetch } = useCampaignData()
  const campaign = visible.find((c) => c.id === campaignId)
  const back = `/app/campaigns/${campaignId}`
  const title = campaign?.status === 'closed' ? 'Reopen campaign' : 'Close campaign'

  return (
    <>
      <PageHeader title={title} backTo={back} />
      {!canManage ? (
        <NoCampaignPermission backTo={back} action={campaign?.status === 'closed' ? 'reopen campaigns' : 'close campaigns'} />
      ) : (
        <CampaignLoadGate isLoading={isLoading} isError={isError} found={Boolean(campaign)} onRetry={refetch}>
          {campaign && (
            <>
              <div className="flex flex-col gap-2">
                <CampaignStatusTag status={campaign.status} className="self-start" />
                <ScreenTitle level={2} title={campaign.name} />
              </div>
              {campaign.status === 'in_progress' && <CloseForm campaign={campaign} />}
              {campaign.status === 'closed' && <ReopenForm campaign={campaign} all={all} names={names} />}
              {campaign.status === 'planned' && (
                <EmptyState
                  icon={Lock}
                  title="Not started yet"
                  action={
                    <ButtonLink to={`${back}/start`} variant="secondary">
                      Start campaign
                    </ButtonLink>
                  }
                >
                  Only a campaign in progress can be closed. A planned campaign you no longer need can be archived or
                  deleted from its page.
                </EmptyState>
              )}
            </>
          )}
        </CampaignLoadGate>
      )}
    </>
  )
}
