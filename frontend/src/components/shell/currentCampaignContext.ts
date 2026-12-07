import { createContext, useContext } from 'react'
import type { Campaign, CampaignStatus, ID } from '../../mocks/types'

export interface CurrentCampaignValue {
  /** The campaign the workspace screens show; null when there is none to pick. */
  campaign: Campaign | null
  /** Campaigns that can be picked: not archived, in progress first, then planned, then closed. */
  campaigns: Campaign[]
  setCampaignId: (id: ID) => void
  isLoading: boolean
}

export const CurrentCampaignContext = createContext<CurrentCampaignValue | null>(null)

export function useCurrentCampaign(): CurrentCampaignValue {
  const value = useContext(CurrentCampaignContext)
  if (!value) throw new Error('useCurrentCampaign must be used inside CurrentCampaignProvider')
  return value
}

const statusOrder: Record<CampaignStatus, number> = { in_progress: 0, planned: 1, closed: 2 }

export const campaignStatusLabels: Record<CampaignStatus, string> = {
  planned: 'Planned',
  in_progress: 'In progress',
  closed: 'Closed',
}

/** Visible campaigns in picking order; the most recent start first within each status. */
export function sortCampaigns(all: Campaign[]): Campaign[] {
  return all
    .filter((c) => !c.archived)
    .sort(
      (a, b) =>
        statusOrder[a.status] - statusOrder[b.status] ||
        (b.actualStart ?? b.plannedStart).localeCompare(a.actualStart ?? a.plannedStart),
    )
}

/** First in progress, else first planned; a closed campaign is never chosen automatically. */
export function defaultCampaign(sorted: Campaign[]): Campaign | null {
  return sorted.find((c) => c.status === 'in_progress') ?? sorted.find((c) => c.status === 'planned') ?? null
}

export const campaignStorageKey = (workspaceId: ID) => `olivetrack.currentCampaign.${workspaceId}`

export function readStoredCampaignId(workspaceId: ID): ID | null {
  try {
    return localStorage.getItem(campaignStorageKey(workspaceId))
  } catch {
    return null // storage blocked (private mode): fall back to the default campaign
  }
}

export function storeCampaignId(workspaceId: ID, id: ID) {
  try {
    localStorage.setItem(campaignStorageKey(workspaceId), id)
  } catch {
    // Not persisted; the choice still holds for this visit.
  }
}
