import type { CampaignCoverage, ID } from '../../../mocks/types'

/**
 * What the coverage picker holds per property: the "Whole property" box and the ticked parcels. Both
 * can be ticked at once on screen, so the duplicate parent/child rule (BR-007) is checked on save.
 */
export type CoverageSelection = Record<ID, { whole: boolean; parcels: ID[] }>

export function selectionFromCoverage(coverage: CampaignCoverage[]): CoverageSelection {
  const selection: CoverageSelection = {}
  for (const c of coverage) {
    const current = selection[c.propertyId] ?? { whole: false, parcels: [] }
    selection[c.propertyId] =
      c.parcelIds === null ? { ...current, whole: true } : { ...current, parcels: [...current.parcels, ...c.parcelIds] }
  }
  return selection
}

/** Coverage entries in the order of `propertyOrder`; a property with both choices yields two entries. */
export function coverageFromSelection(selection: CoverageSelection, propertyOrder: ID[]): CampaignCoverage[] {
  const coverage: CampaignCoverage[] = []
  for (const propertyId of propertyOrder) {
    const s = selection[propertyId]
    if (!s) continue
    if (s.whole) coverage.push({ propertyId, parcelIds: null })
    if (s.parcels.length > 0) coverage.push({ propertyId, parcelIds: s.parcels })
  }
  return coverage
}
