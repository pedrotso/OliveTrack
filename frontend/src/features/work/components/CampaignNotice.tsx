import { Link } from 'react-router-dom'
import type { Campaign, ISODate } from '../../../mocks/types'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { usePermission } from '../../../data/session'
import { formatDate } from '../../../lib/format'
import { workBlockReason } from '../lib/campaignState'

const linkClass = 'font-bold text-olival-600 underline decoration-2 underline-offset-4'

/** Explains a campaign state that blocks new work, with the way forward. Renders nothing when work can be recorded. */
export function CampaignNotice({ campaign, date }: { campaign: Campaign | null; date: ISODate }) {
  const canManage = usePermission('campaigns.manage')
  const reason = workBlockReason(campaign, date)
  if (!reason) return null
  if (reason === 'none' || !campaign)
    return (
      <InlineAlert tone="warn" title="No campaign to record work in">
        Choose a campaign in the bar at the top. Attendance can still be recorded.
      </InlineAlert>
    )
  if (reason === 'planned')
    return (
      <InlineAlert tone="warn" title={`${campaign.name} hasn't started`}>
        <p>Actual work can be recorded once the campaign is in progress. Attendance can still be recorded.</p>
        {canManage ? (
          <Link to={`/app/campaigns/${campaign.id}/start`} className={`mt-1 inline-flex min-h-12 items-center ${linkClass}`}>
            Start campaign
          </Link>
        ) : (
          <p className="mt-1">Ask the owner to start it.</p>
        )}
      </InlineAlert>
    )
  if (reason === 'closed')
    return (
      <InlineAlert tone="info" title={`${campaign.name} is closed`}>
        <p>New work can't be recorded in a closed campaign. To correct work already recorded, the campaign must be reopened first.</p>
        <Link to={`/app/campaigns/${campaign.id}`} className={`mt-1 inline-flex min-h-12 items-center ${linkClass}`}>
          View campaign
        </Link>
      </InlineAlert>
    )
  return (
    <InlineAlert tone="warn" title="Date before the campaign started">
      {campaign.name} started on {formatDate(campaign.actualStart)}. Choose a working date from then on.
    </InlineAlert>
  )
}
