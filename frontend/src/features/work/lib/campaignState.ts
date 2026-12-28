import type { Campaign, ISODate } from '../../../mocks/types'

/** Why actual work cannot be recorded in this campaign on this date, or null when it can (UC-10 preconditions). */
export function workBlockReason(campaign: Campaign | null, date: ISODate): 'none' | 'planned' | 'closed' | 'before-start' | null {
  if (!campaign) return 'none'
  if (campaign.status === 'planned') return 'planned'
  if (campaign.status === 'closed') return 'closed'
  if (campaign.actualStart && date < campaign.actualStart) return 'before-start'
  return null
}
