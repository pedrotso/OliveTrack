// Same-business duplicate warnings (UC-07 step 3, BR-014): warnings only, never automatic merging.
import type { ID, Worker } from '../../../mocks/types'
import { normalise } from './workerText'

export type DuplicateReason = 'document' | 'name' | 'phone'

export interface PossibleDuplicate {
  worker: Worker
  reasons: DuplicateReason[]
}

export const duplicateReasonLabels: Record<DuplicateReason, string> = {
  document: 'Same document number',
  name: 'Similar name',
  phone: 'Same phone',
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    previous = current
  }
  return previous[b.length]
}

const nameWords = (name: string) =>
  name
    .split(/\s+/)
    .map(normalise)
    .filter(Boolean)

/** Same letters ignoring case, accents and spaces; up to two typos; or every word of one name in the other. */
export function similarNames(a: string, b: string): boolean {
  const x = normalise(a)
  const y = normalise(b)
  if (!x || !y) return false
  if (x === y) return true
  if (Math.min(x.length, y.length) >= 8 && editDistance(x, y) <= 2) return true
  const wa = nameWords(a)
  const wb = nameWords(b)
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa]
  return short.length >= 2 && short.every((w) => long.includes(w))
}

/** Document numbers compared without spaces, dots or dashes; letters and leading zeros count. */
const documentKey = (value: string | null) => normalise(value)
/** The last nine digits, so "+34 600 000 001" matches "600000001". */
const phoneKey = (value: string | null) => (value ?? '').replace(/\D/g, '').slice(-9)

export function findPossibleDuplicates(
  candidate: Pick<Worker, 'fullName' | 'idNumber' | 'phone'>,
  workers: Worker[],
  excludeId?: ID,
): PossibleDuplicate[] {
  const doc = documentKey(candidate.idNumber)
  const phone = phoneKey(candidate.phone)
  const matches: PossibleDuplicate[] = []
  for (const worker of workers) {
    if (worker.id === excludeId) continue
    const reasons: DuplicateReason[] = []
    if (doc && documentKey(worker.idNumber) === doc) reasons.push('document')
    if (similarNames(candidate.fullName, worker.fullName)) reasons.push('name')
    if (phone.length >= 9 && phoneKey(worker.phone) === phone) reasons.push('phone')
    if (reasons.length > 0) matches.push({ worker, reasons })
  }
  return matches
}
