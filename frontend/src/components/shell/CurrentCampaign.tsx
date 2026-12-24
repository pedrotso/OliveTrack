import { useMemo, useState, type ReactNode } from 'react'
import { useList } from '../../data/hooks'
import { useSession } from '../../data/session'
import type { ID } from '../../mocks/types'
import {
  CurrentCampaignContext,
  defaultCampaign,
  readStoredCampaignId,
  sortCampaigns,
  storeCampaignId,
  type CurrentCampaignValue,
} from './currentCampaignContext'

/** Holds the campaign picked in the app bar; the choice is remembered per workspace on this device. */
export function CurrentCampaignProvider({ children }: { children: ReactNode }) {
  const { workspace } = useSession()
  const { data, isLoading } = useList('campaigns')
  const [choice, setChoice] = useState(() => ({ workspaceId: workspace.id, id: readStoredCampaignId(workspace.id) }))
  const chosenId = choice.workspaceId === workspace.id ? choice.id : readStoredCampaignId(workspace.id)

  const value = useMemo<CurrentCampaignValue>(() => {
    const campaigns = sortCampaigns(data ?? [])
    return {
      campaigns,
      campaign: campaigns.find((c) => c.id === chosenId) ?? defaultCampaign(campaigns),
      isLoading,
      setCampaignId: (id: ID) => {
        storeCampaignId(workspace.id, id)
        setChoice({ workspaceId: workspace.id, id })
      },
    }
  }, [data, chosenId, isLoading, workspace.id])

  return <CurrentCampaignContext.Provider value={value}>{children}</CurrentCampaignContext.Provider>
}
