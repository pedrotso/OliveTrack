import { useState } from 'react'
import { CalendarPlus, Check, Plus, Sprout } from 'lucide-react'
import ActionDock from '../../../components/shell/ActionDock'
import PageHeader from '../../../components/shell/PageHeader'
import { useCurrentCampaign } from '../../../components/shell/currentCampaignContext'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { Checkbox } from '../../../components/ui/Checkbox'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { LoadingState } from '../../../components/ui/LoadingState'
import { RecordCard } from '../../../components/ui/RecordCard'
import { CampaignStatusTag } from '../../../components/ui/StatusTag'
import { usePermission, useSession } from '../../../data/session'
import { formatDate } from '../../../lib/format'
import type { Campaign, CampaignStatus } from '../../../mocks/types'
import { coverageSummary, type Names } from '../lib/campaignRules'
import { useCampaignData } from '../lib/useCampaignData'

const sections: { status: CampaignStatus; title: string }[] = [
  { status: 'in_progress', title: 'In progress' },
  { status: 'planned', title: 'Planned' },
  { status: 'closed', title: 'Closed' },
]

/** Most recent first: by actual start when started, otherwise by planned start. */
const byStart = (a: Campaign, b: Campaign) => (b.actualStart ?? b.plannedStart).localeCompare(a.actualStart ?? a.plannedStart)

function dateLines(c: Campaign) {
  const planned = `Planned ${formatDate(c.plannedStart)} – ${c.plannedEnd ? formatDate(c.plannedEnd) : 'end not set'}`
  const actual =
    c.status === 'planned'
      ? 'Not started'
      : `Actual ${formatDate(c.actualStart)} – ${c.actualEnd ? formatDate(c.actualEnd) : 'not closed'}`
  return { planned, actual }
}

function CampaignCard({ campaign, names, isCurrent }: { campaign: Campaign; names: Names; isCurrent: boolean }) {
  const { planned, actual } = dateLines(campaign)
  return (
    <RecordCard
      sync={campaign.sync}
      to={`/app/campaigns/${campaign.id}`}
      footer={
        isCurrent ? (
          <span className="inline-flex items-center gap-1 text-small font-bold text-olival-700">
            <Check aria-hidden="true" className="size-4" />
            Current campaign
          </span>
        ) : campaign.archived ? (
          <span className="text-small font-bold text-muted">Archived</span>
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <h3 className="min-w-0 flex-1 font-bold break-words">{campaign.name}</h3>
        <CampaignStatusTag status={campaign.status} />
      </div>
      <p className="text-small">
        <span className="block">{planned}</span>
        <span className="block text-muted">{actual}</span>
      </p>
      <p className="text-small text-muted break-words">{coverageSummary(campaign.coverage, names)}</p>
    </RecordCard>
  )
}

export default function CampaignsListPage() {
  const { visible, names, isLoading, isError, refetch } = useCampaignData()
  const { campaign: current } = useCurrentCampaign()
  const { online } = useSession()
  const canManage = usePermission('campaigns.manage')
  const [showArchived, setShowArchived] = useState(false)

  const archivedCount = visible.filter((c) => c.archived).length
  const shown = visible.filter((c) => showArchived || !c.archived)

  let content
  if (isLoading) content = <LoadingState label="Loading campaigns…" />
  else if (isError)
    content = (
      <ErrorState
        title="Couldn't load campaigns"
        action={
          <Button variant="secondary" onClick={refetch}>
            Try again
          </Button>
        }
      >
        Check the connection and try again. Campaigns saved on this phone are safe.
      </ErrorState>
    )
  else if (shown.length === 0)
    content = (
      <EmptyState
        icon={Sprout}
        title="No campaigns yet"
        action={
          canManage && online ? (
            <ButtonLink to="/app/campaigns/new" icon={CalendarPlus}>
              New campaign
            </ButtonLink>
          ) : undefined
        }
      >
        {canManage
          ? 'Create a planned campaign, choose the properties or parcels it covers, then start it when harvesting begins.'
          : 'The owner creates campaigns. They appear here when they cover a property you work on.'}
      </EmptyState>
    )
  else
    content = sections.map(({ status, title }) => {
      const items = shown.filter((c) => c.status === status).sort(byStart)
      if (items.length === 0) return null
      return (
        <section key={status} aria-labelledby={`campaigns-${status}`} className="flex flex-col gap-3">
          <h2 id={`campaigns-${status}`} className="font-display text-section font-bold">
            {title} <span className="font-body text-small font-normal text-muted">({items.length})</span>
          </h2>
          <ul className="flex flex-col gap-3">
            {items.map((c) => (
              <li key={c.id}>
                <CampaignCard campaign={c} names={names} isCurrent={c.id === current?.id} />
              </li>
            ))}
          </ul>
        </section>
      )
    })

  return (
    <>
      <PageHeader title="Campaigns" backTo="/app/more" />
      {!isLoading && !isError && (
        <Checkbox
          checked={showArchived}
          onChange={setShowArchived}
          label={archivedCount > 0 ? `Show archived (${archivedCount})` : 'Show archived (none)'}
        />
      )}
      {content}
      {canManage && !online && !isLoading && (
        <p className="text-small text-muted">New campaigns need a connection. You can still open and start planned ones.</p>
      )}
      {canManage && (
        <ActionDock>
          {online ? (
            <ButtonLink to="/app/campaigns/new" icon={Plus} size="lg" block>
              New campaign
            </ButtonLink>
          ) : (
            <Button icon={Plus} size="lg" block disabled>
              New campaign
            </Button>
          )}
        </ActionDock>
      )}
    </>
  )
}
