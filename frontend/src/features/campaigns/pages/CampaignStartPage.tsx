import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { CloudOff, Play, Smartphone, Users } from 'lucide-react'
import ActionDock from '../../../components/shell/ActionDock'
import PageHeader from '../../../components/shell/PageHeader'
import ScreenTitle from '../../../components/shell/ScreenTitle'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { DateInput } from '../../../components/ui/DateInput'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { CampaignStatusTag } from '../../../components/ui/StatusTag'
import { useToast } from '../../../components/ui/toastContext'
import { useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { formatDate } from '../../../lib/format'
import type { Campaign } from '../../../mocks/types'
import { CampaignLoadGate, NoCampaignPermission } from '../components/CampaignNotice'
import { CoverageList } from '../components/CoverageList'
import { describeConflict, executionConflicts, todayIn, type Names } from '../lib/campaignRules'
import type { CampaignNoticeState } from '../lib/notice'
import { useCampaignData } from '../lib/useCampaignData'

function StartForm({ campaign, all, names }: { campaign: Campaign; all: Campaign[]; names: Names }) {
  const navigate = useNavigate()
  const { workspace, online } = useSession()
  const { showToast } = useToast()
  const save = useSaveRecord('campaigns')
  const today = todayIn(workspace.timezone)
  const [actualStart, setActualStart] = useState(today)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  // Checked against the campaigns this phone knows; the server checks again on acceptance (A2).
  const conflicts = executionConflicts(campaign.id, campaign.coverage, all)

  function review() {
    if (!actualStart) setError('Enter the date harvesting actually started.')
    else if (actualStart > today) setError(`The actual start can't be later than today (${formatDate(today)}).`)
    else {
      setError(null)
      setConfirming(true)
      return
    }
    requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
  }

  async function start() {
    const stored = await save.mutateAsync({ ...campaign, status: 'in_progress', actualStart })
    setConfirming(false)
    if (stored.sync === 'accepted') showToast('Campaign started')
    else showToast('Campaign start saved on this phone. It becomes official when the server accepts it.', { icon: Smartphone, duration: 7000 })
    const state: CampaignNoticeState = { notice: 'started' }
    navigate(`/app/campaigns/${campaign.id}`, { replace: true, state })
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <CampaignStatusTag status={campaign.status} className="self-start" />
        <ScreenTitle level={2} title={campaign.name} />
        <p className="text-small text-muted">
          Starting changes the campaign from Planned to In progress, so work and trips can be recorded for its coverage.
          Plans, attendance and trips never start a campaign on their own.
        </p>
      </div>

      {!online && (
        <InlineAlert tone="info" icon={CloudOff} title="You're offline: the start is saved on this phone">
          It shows as "Saved on this phone" and becomes official when the server accepts it. Work and trips you record
          meanwhile wait for the start to be accepted first.
        </InlineAlert>
      )}

      <Field
        label="Actual start date"
        required
        error={error}
        hint={`The day harvesting really began. Planned start: ${formatDate(campaign.plannedStart)}. Not later than today.`}
      >
        <DateInput
          value={actualStart}
          max={today}
          onChange={(value) => {
            setActualStart(value)
            if (error) setError(null)
          }}
        />
      </Field>

      <section aria-labelledby="start-coverage" className="flex flex-col gap-2.5">
        <h3 id="start-coverage" className="font-display text-section font-bold">
          Coverage to start
        </h3>
        <CoverageList coverage={campaign.coverage} names={names} />
        <p className="text-small text-muted">
          While in progress, these areas can't be in progress in another campaign. A whole property blocks each of its
          parcels; different parcels of one property can run in separate campaigns.
        </p>
      </section>

      {conflicts.length > 0 && (
        <InlineAlert tone="err" title="This campaign can't start yet">
          <p>{conflicts.map((c) => describeConflict(c, names)).join(' ')}</p>
          <p className="mt-1">Close that campaign first, or change this campaign's coverage.</p>
        </InlineAlert>
      )}

      <InlineAlert tone="info" icon={Users} title="Starting from two phones at once">
        If someone else starts a campaign on the same area at the same time, only one start is accepted. The other is
        kept for review, with its work and trips, and nothing is lost.
      </InlineAlert>

      <ActionDock>
        <Button size="lg" icon={Play} block disabled={conflicts.length > 0} onClick={review}>
          Start campaign
        </Button>
      </ActionDock>

      <ConfirmSheet
        open={confirming}
        title={`Start ${campaign.name}?`}
        consequence={
          <>
            It changes from Planned to In progress with actual start {formatDate(actualStart)}, and its areas are
            reserved for it.{' '}
            {online
              ? 'To change the date later, the owner corrects it.'
              : 'You are offline: it is saved on this phone and becomes official when the server accepts it.'}
          </>
        }
        confirmLabel="Yes, start campaign"
        cancelLabel="Not now"
        busy={save.isPending}
        onConfirm={() => void start()}
        onCancel={() => setConfirming(false)}
      />
    </>
  )
}

export default function CampaignStartPage() {
  const { campaignId } = useParams()
  const canManage = usePermission('campaigns.manage')
  const { all, visible, names, isLoading, isError, refetch } = useCampaignData()
  const campaign = visible.find((c) => c.id === campaignId)
  const back = `/app/campaigns/${campaignId}`

  return (
    <>
      <PageHeader title="Start campaign" backTo={back} />
      {!canManage ? (
        <NoCampaignPermission backTo={back} action="start campaigns" />
      ) : (
        <CampaignLoadGate isLoading={isLoading} isError={isError} found={Boolean(campaign)} onRetry={refetch}>
          {campaign && campaign.status !== 'planned' ? (
            <EmptyState
              icon={Play}
              title={campaign.status === 'in_progress' ? 'Already in progress' : 'This campaign is closed'}
              action={
                <ButtonLink to={back} variant="secondary">
                  Back to campaign
                </ButtonLink>
              }
            >
              {campaign.status === 'in_progress'
                ? `It started on ${formatDate(campaign.actualStart)}.`
                : 'A closed campaign is reopened, not started again.'}
            </EmptyState>
          ) : (
            campaign && <StartForm campaign={campaign} all={all} names={names} />
          )}
        </CampaignLoadGate>
      )}
    </>
  )
}
