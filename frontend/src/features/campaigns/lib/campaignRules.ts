// Pure campaign rules used by the screens (UC-06, BR-007–BR-010, BR-038, FR-014–FR-019).
// The server validates the same rules again; these only give the user an early, clear answer.
import {
  findCampaignExecutionConflicts,
  findDuplicateWholeAndParcelCoverage,
  isAreaInCampaignCoverage,
  isDeliveryEligibleForTotals,
  resolveCanonicalAssignedWeightKg,
  sumDecimals,
  type P5CampaignCoverage,
} from '@app/shared'
import type {
  Campaign,
  CampaignCoverage,
  Delivery,
  ID,
  ISODate,
  Parcel,
  Property,
  User,
  WeighingTicket,
  WorkArea,
  WorkPeriod,
  WorkPlan,
} from '../../../mocks/types'

/** Today's business date ('YYYY-MM-DD') in the workspace time zone, not the device's. */
export function todayIn(timeZone: string): ISODate {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

/** Everyone may consult the campaigns that touch at least one property in their scope. */
export function isInScope(user: User, campaign: Campaign): boolean {
  if (user.propertyScope === 'all') return true
  const scope = user.propertyScope
  return campaign.coverage.some((c) => scope.includes(c.propertyId))
}

export interface Names {
  property: (id: ID) => string
  parcel: (id: ID) => string
}

export function makeNames(properties: Property[] | undefined, parcels: Parcel[] | undefined): Names {
  const props = new Map((properties ?? []).map((p) => [p.id, p.name]))
  const pars = new Map((parcels ?? []).map((p) => [p.id, p.name]))
  return {
    property: (id) => props.get(id) ?? 'Unknown property',
    parcel: (id) => pars.get(id) ?? 'Unknown parcel',
  }
}

/** "Whole property" or the parcel names, for one coverage entry. */
export function coverageDetail(entry: CampaignCoverage, names: Names): string {
  if (entry.parcelIds === null) return 'Whole property'
  const list = entry.parcelIds.map(names.parcel).join(', ')
  return entry.parcelIds.length === 1 ? `Parcel ${list}` : `Parcels ${list}`
}

/** One line for lists: "Cortijo La Loma (whole) · Finca Los Almendros (2 parcels)". */
export function coverageSummary(coverage: CampaignCoverage[], names: Names): string {
  if (coverage.length === 0) return 'No coverage'
  return coverage
    .map((c) => {
      const n = c.parcelIds?.length ?? 0
      const detail = c.parcelIds === null ? 'whole property' : `${n} ${n === 1 ? 'parcel' : 'parcels'}`
      return `${names.property(c.propertyId)} (${detail})`
    })
    .join(' · ')
}

function toSharedCoverage(coverage: CampaignCoverage[]): P5CampaignCoverage[] {
  return coverage.flatMap<P5CampaignCoverage>((c) =>
    c.parcelIds === null
      ? [{ propertyId: c.propertyId, parcelId: null }]
      : c.parcelIds.map((parcelId) => ({ propertyId: c.propertyId, parcelId })),
  )
}

/** Whether a work or delivery area lies inside the coverage. Whole-property work needs whole-property coverage. */
export function areaInCoverage(coverage: CampaignCoverage[], area: WorkArea): boolean {
  return isAreaInCampaignCoverage(toSharedCoverage(coverage), area)
}

/** Properties where the whole property and one of its parcels are both chosen (BR-007). */
export function duplicateCoverage(coverage: CampaignCoverage[]): ID[] {
  return findDuplicateWholeAndParcelCoverage(toSharedCoverage(coverage))
}

export interface ExecutionConflict {
  campaign: Campaign
  propertyId: ID
  /** null: the whole property is involved. */
  parcelIds: ID[] | null
}

/**
 * Other In progress campaigns that already execute in the same area (BR-008, FR-019). A whole
 * property conflicts with each of its parcels; distinct parcels may run at the same time. Archival
 * never releases In progress coverage, so archived campaigns count too.
 */
export function executionConflicts(campaignId: ID, coverage: CampaignCoverage[], all: Campaign[]): ExecutionConflict[] {
  const byId = new Map(all.map((c) => [c.id, c]))
  return findCampaignExecutionConflicts(
    campaignId,
    toSharedCoverage(coverage),
    all.map((c) => ({
      id: c.id,
      name: c.name,
      lifecycleStatus: c.status,
      coverage: toSharedCoverage(c.coverage),
    })),
  ).map((conflict) => ({
    campaign: byId.get(conflict.conflictingCampaignId)!,
    propertyId: conflict.propertyId,
    parcelIds: conflict.parcelIds,
  }))
}

export function describeConflict(conflict: ExecutionConflict, names: Names): string {
  const where =
    conflict.parcelIds === null
      ? names.property(conflict.propertyId)
      : `${names.property(conflict.propertyId)} · ${conflict.parcelIds.map(names.parcel).join(', ')}`
  return `${where} is already in progress in "${conflict.campaign.name}".`
}

export interface Dependents {
  workPeriods: number
  plans: number
  deliveries: number
}

export const dependentTotal = (d: Dependents) => d.workPeriods + d.plans + d.deliveries

/** Records of a campaign whose area matches `inArea` (all its records when omitted). */
export function campaignDependents(
  campaignId: ID,
  data: { workPeriods?: WorkPeriod[]; plans?: WorkPlan[]; deliveries?: Delivery[] },
  inArea: (area: WorkArea) => boolean = () => true,
): Dependents {
  return {
    workPeriods: (data.workPeriods ?? []).filter((w) => w.campaignId === campaignId && inArea(w.area)).length,
    plans: (data.plans ?? []).filter((p) => p.campaignId === campaignId && p.assignments.some((a) => inArea(a.area))).length,
    deliveries: (data.deliveries ?? []).filter((d) => d.campaignId === campaignId && d.sources.some((s) => inArea(s.area))).length,
  }
}

export function describeDependents(d: Dependents): string {
  const parts: string[] = []
  if (d.workPeriods) parts.push(`${d.workPeriods} work ${d.workPeriods === 1 ? 'period' : 'periods'}`)
  if (d.plans) parts.push(`${d.plans} ${d.plans === 1 ? 'plan' : 'plans'}`)
  if (d.deliveries) parts.push(`${d.deliveries} ${d.deliveries === 1 ? 'trip' : 'trips'}`)
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

export interface CampaignTotals {
  /** Delivered, non-cancelled trips of the campaign (BR-038), with or without a ticket. */
  counted: number
  /** Sum of the tickets' assigned kg; null when no counted trip has one yet. */
  assignedKg: number | null
  /** Counted trips without a ticket or whose ticket has no assigned kg. */
  missingWeight: number
  /** Counted trips the server has not accepted yet: the totals are provisional. */
  notAccepted: number
}

export function campaignTotals(campaignId: ID, deliveries: Delivery[], tickets: WeighingTicket[]): CampaignTotals {
  const counted = deliveries.filter(
    (d) => d.campaignId === campaignId && isDeliveryEligibleForTotals({ deliveryStatus: d.status }),
  )
  const ticketOf = new Map(tickets.map((t) => [t.deliveryId, t]))
  const knownWeights: string[] = []
  for (const d of counted) {
    const canonicalKg = resolveCanonicalAssignedWeightKg({
      assignedWeightKg: ticketOf.get(d.id)?.assignedKg,
    })
    if (canonicalKg !== null) {
      knownWeights.push(canonicalKg)
    }
  }
  return {
    counted: counted.length,
    assignedKg: knownWeights.length > 0 ? Number(sumDecimals(knownWeights)) : null,
    missingWeight: counted.length - knownWeights.length,
    notAccepted: counted.filter((d) => d.sync !== 'accepted').length,
  }
}

/** Latest business date with recorded work or a trip in this campaign; closing earlier would leave it outside. */
export function lastActivityDate(campaignId: ID, workPeriods: WorkPeriod[], deliveries: Delivery[]): ISODate | null {
  const dates = [
    ...workPeriods.filter((w) => w.campaignId === campaignId).map((w) => w.date),
    ...deliveries.filter((d) => d.campaignId === campaignId && d.status !== 'cancelled').map((d) => d.departedAt.slice(0, 10)),
  ]
  return dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null
}
