import type { CampaignStatus, ID, P5CampaignCoverage } from '../p5.js'

export interface AreaTarget {
  propertyId: ID
  parcelId: ID | null
}

export interface CampaignCoverageLike {
  id: ID
  name: string
  lifecycleStatus: CampaignStatus
  coverage: readonly P5CampaignCoverage[]
}

export interface CampaignExecutionConflict {
  conflictingCampaignId: ID
  conflictingCampaignName: string
  propertyId: ID
  parcelIds: ID[] | null
}

/**
 * Checks whether a work or delivery area falls within campaign coverage (BR-007).
 * Whole-property entries (parcelId === null) cover the property and all its parcels.
 */
export function isAreaInCampaignCoverage(
  coverage: readonly P5CampaignCoverage[],
  area: AreaTarget,
): boolean {
  const hasWholeProperty = coverage.some(
    (entry) => entry.propertyId === area.propertyId && entry.parcelId === null,
  )
  if (hasWholeProperty) return true
  if (area.parcelId === null) return false
  return coverage.some(
    (entry) =>
      entry.propertyId === area.propertyId && entry.parcelId === area.parcelId,
  )
}

/**
 * Returns property IDs where both whole-property coverage and specific parcel coverage
 * are present (forbidden by BR-007).
 */
export function findDuplicateWholeAndParcelCoverage(
  coverage: readonly P5CampaignCoverage[],
): ID[] {
  const whole = new Set<ID>()
  const parcelSpecific = new Set<ID>()
  for (const entry of coverage) {
    if (entry.parcelId === null) whole.add(entry.propertyId)
    else parcelSpecific.add(entry.propertyId)
  }
  const duplicates: ID[] = []
  for (const propertyId of whole) {
    if (parcelSpecific.has(propertyId)) {
      duplicates.push(propertyId)
    }
  }
  return duplicates
}

/**
 * Detects other in-progress campaigns occupying overlapping properties/parcels (BR-008, FR-019).
 * Archival does not release coverage of an in-progress campaign.
 */
export function findCampaignExecutionConflicts(
  targetCampaignId: ID | null,
  targetCoverage: readonly P5CampaignCoverage[],
  allCampaigns: readonly CampaignCoverageLike[],
): CampaignExecutionConflict[] {
  const conflicts: CampaignExecutionConflict[] = []

  const groupByProperty = (items: readonly P5CampaignCoverage[]) => {
    const map = new Map<ID, ID[] | null>()
    for (const item of items) {
      if (item.parcelId === null) {
        map.set(item.propertyId, null)
      } else {
        const existing = map.get(item.propertyId)
        if (existing !== null) {
          map.set(item.propertyId, [...(existing ?? []), item.parcelId])
        }
      }
    }
    return map
  }

  const mineByProp = groupByProperty(targetCoverage)

  for (const other of allCampaigns) {
    if (other.id === targetCampaignId || other.lifecycleStatus !== 'in_progress') {
      continue
    }
    const theirsByProp = groupByProperty(other.coverage)
    for (const [propertyId, myParcels] of mineByProp.entries()) {
      if (!theirsByProp.has(propertyId)) continue
      const theirParcels = theirsByProp.get(propertyId) ?? null
      if (myParcels === null || theirParcels === null) {
        conflicts.push({
          conflictingCampaignId: other.id,
          conflictingCampaignName: other.name,
          propertyId,
          parcelIds: myParcels ?? theirParcels,
        })
      } else {
        const overlapping = myParcels.filter((id) => theirParcels.includes(id))
        if (overlapping.length > 0) {
          conflicts.push({
            conflictingCampaignId: other.id,
            conflictingCampaignName: other.name,
            propertyId,
            parcelIds: overlapping,
          })
        }
      }
    }
  }

  return conflicts
}
