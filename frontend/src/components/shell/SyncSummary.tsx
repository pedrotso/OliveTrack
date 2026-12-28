import { useQueries, type UseQueryResult } from '@tanstack/react-query'
import { CloudOff } from 'lucide-react'
import { SyncStamp } from '../ui/SyncStamp'
import { getRepository } from '../../data/repository'
import { LOCAL_NETWORK_MODE } from '../../data/hooks'
import { queryKeys } from '../../data/queryKeys'
import { useSession } from '../../data/session'
import type { EntityKind, SyncMeta } from '../../mocks/types'

// Every collection that carries a sync state (files have an upload state instead).
const syncedKinds = [
  'properties',
  'parcels',
  'campaigns',
  'workers',
  'plans',
  'attendance',
  'workPeriods',
  'deliveries',
  'tickets',
  'analyses',
  'values',
] as const satisfies readonly EntityKind[]

interface SyncCounts {
  pending: number
  review: number
  loading: boolean
}

// Module-level so TanStack Query can keep the combined result stable between renders.
function countSync(results: UseQueryResult<SyncMeta[]>[]): SyncCounts {
  let pending = 0
  let review = 0
  for (const result of results) {
    for (const record of result.data ?? []) {
      if (record.sync === 'local' || record.sync === 'sending') pending++
      else if (record.sync === 'review') review++
    }
  }
  return { pending, review, loading: results.some((r) => r.isPending) }
}

/** Presentational part, also used by the component catalogue. */
export function SyncSummaryView({ pending, review, online }: { pending: number; review: number; online: boolean }) {
  let stamp
  if (pending > 0) stamp = <SyncStamp state="local" label={`${pending} to send`} />
  else if (review > 0) stamp = <SyncStamp state="review" label={`${review} ${review === 1 ? 'needs' : 'need'} review`} />
  else if (!online)
    stamp = (
      <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-dashed border-muted bg-surface py-0.5 pr-2.5 pl-2 text-caption font-bold whitespace-nowrap text-muted">
        <CloudOff aria-hidden="true" className="size-[15px]" />
        Offline
      </span>
    )
  else stamp = <SyncStamp state="accepted" label="Up to date" />

  return (
    <p className="shrink-0">
      <span className="sr-only">Sync: </span>
      {stamp}
    </p>
  )
}

/** Workspace-wide sync state for the app bar: records still on this phone, then records to review. */
export default function SyncSummary() {
  const { workspace, online } = useSession()
  const counts = useQueries({
    queries: syncedKinds.map((kind) => ({
      networkMode: LOCAL_NETWORK_MODE,
      queryKey: queryKeys.list(workspace.id, kind),
      queryFn: async (): Promise<SyncMeta[]> => getRepository().list(workspace.id, kind),
    })),
    combine: countSync,
  })
  // Say nothing until every list is read, rather than a premature "Up to date".
  if (counts.loading) return null
  return <SyncSummaryView pending={counts.pending} review={counts.review} online={online} />
}
