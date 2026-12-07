import type { Campaign, PlanAssignment, User } from '../../../mocks/types'
import { areaKey, coverageAreas, plural, workerName, type ReferenceMaps } from './planning'

/**
 * Assignments of a source plan or day of work that may be proposed in this campaign: covered areas the
 * user can plan and active workers only (UC-08 A5, A6, A8). `note` says what was left out.
 */
export function eligibleSource(assignments: PlanAssignment[], campaign: Campaign, refs: ReferenceMaps, user: User) {
  const areas = new Set(coverageAreas(campaign, refs, user).map(areaKey))
  const inactive = new Set<string>()
  let outside = 0
  const kept = assignments.filter((a) => {
    if (!areas.has(areaKey(a.area))) {
      outside += 1
      return false
    }
    if (refs.workers.get(a.workerId)?.active === false) {
      inactive.add(a.workerId)
      return false
    }
    return true
  })
  const notes = [
    inactive.size ? `Not copied, inactive: ${[...inactive].map((id) => workerName(id, refs.workers)).join(', ')}.` : '',
    outside ? `Not copied: ${plural(outside, 'assignment')} outside this campaign's work areas or your access.` : '',
  ].filter(Boolean)
  return { kept, note: notes.join(' ') || null }
}
