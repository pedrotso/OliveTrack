import { useMemo } from 'react'
import { useList } from '../../../data/hooks'
import { useSession } from '../../../data/session'
import { isInScope, makeNames } from './campaignRules'

/** Campaigns the user may consult, plus the property and parcel names their coverage needs. */
export function useCampaignData() {
  const { user } = useSession()
  const campaigns = useList('campaigns')
  const properties = useList('properties')
  const parcels = useList('parcels')

  const names = useMemo(() => makeNames(properties.data, parcels.data), [properties.data, parcels.data])
  const visible = useMemo(() => (campaigns.data ?? []).filter((c) => isInScope(user, c)), [campaigns.data, user])

  return {
    /** Every campaign of the workspace, for execution-conflict checks. */
    all: campaigns.data ?? [],
    /** Campaigns in the user's property scope. */
    visible,
    properties: properties.data ?? [],
    parcels: parcels.data ?? [],
    names,
    isLoading: campaigns.isLoading || properties.isLoading || parcels.isLoading,
    isError: campaigns.isError || properties.isError || parcels.isError,
    refetch: () => {
      void campaigns.refetch()
      void properties.refetch()
      void parcels.refetch()
    },
  }
}
