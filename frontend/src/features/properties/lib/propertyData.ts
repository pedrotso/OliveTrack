import { useList } from '../../../data/hooks'
import type { Campaign, Delivery, ID, Parcel, User, WorkArea, WorkPeriod, WorkPlan } from '../../../mocks/types'
import { formatHectares } from '../../../lib/format'

/** Owner sees every property; a manager only the properties in their scope. */
export function inScope(user: User, propertyId: ID): boolean {
  return user.propertyScope === 'all' || user.propertyScope.includes(propertyId)
}

/** Unknown area is written out, never shown as 0 ha (UC-05 A2, BR-005). */
export function areaText(ha: number | null): string {
  return ha === null ? 'Area not recorded' : formatHectares(ha)
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}

/** Names compare without case, accents or extra spaces: "Loma alta" clashes with "Loma Alta ". */
export function sameName(a: string, b: string): boolean {
  const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().replace(/\s+/g, ' ').toLowerCase()
  return norm(a) === norm(b)
}

/** Properties and parcels of the workspace, as the property screens need them. */
export function useStructure() {
  const properties = useList('properties')
  const parcels = useList('parcels')
  return {
    properties: properties.data,
    parcels: parcels.data,
    isPending: properties.isPending || parcels.isPending,
    isError: properties.isError || parcels.isError,
    refetch: () => {
      void properties.refetch()
      void parcels.refetch()
    },
  }
}

/** Everything that can depend on a property or parcel; needed to decide whether it can be deleted. */
export function useDependents() {
  const campaigns = useList('campaigns')
  const plans = useList('plans')
  const work = useList('workPeriods')
  const deliveries = useList('deliveries')
  const all = [campaigns, plans, work, deliveries]
  const data: Dependents | undefined =
    campaigns.data && plans.data && work.data && deliveries.data
      ? { campaigns: campaigns.data, plans: plans.data, work: work.data, deliveries: deliveries.data }
      : undefined
  return {
    data,
    isPending: all.some((q) => q.isPending),
    isError: all.some((q) => q.isError),
    refetch: () => all.forEach((q) => void q.refetch()),
  }
}

export interface Dependents {
  campaigns: Campaign[]
  plans: WorkPlan[]
  work: WorkPeriod[]
  deliveries: Delivery[]
}

/** Campaigns whose coverage includes the property, whole or by some of its parcels. */
export function campaignsCovering(propertyId: ID, campaigns: Campaign[]): Campaign[] {
  return campaigns.filter((c) => c.coverage.some((cov) => cov.propertyId === propertyId))
}

/**
 * Why a property or parcel cannot be deleted (BR-006, FR-013). An empty list means nothing depends on it.
 * `match` decides whether an area of a plan, work period or delivery belongs to the record.
 */
function blockers(
  dependents: Dependents,
  coveredBy: (c: Campaign) => boolean,
  match: (area: WorkArea) => boolean,
): string[] {
  const reasons: string[] = []
  const campaigns = dependents.campaigns.filter(coveredBy).length
  if (campaigns) reasons.push(plural(campaigns, 'campaign'))
  if (dependents.plans.some((p) => p.assignments.some((a) => match(a.area)))) reasons.push('planned work')
  if (dependents.work.some((w) => match(w.area))) reasons.push('recorded work')
  if (dependents.deliveries.some((d) => d.sources.some((s) => match(s.area)))) reasons.push('deliveries')
  return reasons
}

export function propertyBlockers(propertyId: ID, dependents: Dependents): string[] {
  return blockers(
    dependents,
    (c) => c.coverage.some((cov) => cov.propertyId === propertyId),
    (area) => area.propertyId === propertyId,
  )
}

export function parcelBlockers(parcel: Parcel, dependents: Dependents): string[] {
  return blockers(
    dependents,
    (c) => c.coverage.some((cov) => cov.propertyId === parcel.propertyId && cov.parcelIds?.includes(parcel.id)),
    (area) => area.parcelId === parcel.id,
  )
}

/** "2 campaigns, recorded work and deliveries" */
export function joinReasons(reasons: string[]): string {
  if (reasons.length <= 1) return reasons.join('')
  return `${reasons.slice(0, -1).join(', ')} and ${reasons[reasons.length - 1]}`
}

/** Fields every new record starts with; the repository sets the final revision and sync state. */
export function newRecordMeta(id: ID, workspaceId: ID) {
  return { id, workspaceId, revision: 0, sync: 'local' as const, updatedAt: new Date().toISOString() }
}
