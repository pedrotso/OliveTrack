import { useMemo } from 'react'
import { useList } from '../../../data/hooks'
import { byId, type ReferenceMaps } from './planning'

/** Properties, parcels and workers by id, with one loading and one error state for the screen. */
export function useReferenceData() {
  const properties = useList('properties')
  const parcels = useList('parcels')
  const workers = useList('workers')
  const maps = useMemo<ReferenceMaps>(
    () => ({ properties: byId(properties.data), parcels: byId(parcels.data), workers: byId(workers.data) }),
    [properties.data, parcels.data, workers.data],
  )
  const queries = [properties, parcels, workers]
  return {
    ...maps,
    workerList: workers.data ?? [],
    isPending: queries.some((q) => q.isPending),
    isError: queries.some((q) => q.isError),
    refetch: () => queries.forEach((q) => void q.refetch()),
  }
}
