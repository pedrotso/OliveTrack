// Labels and text helpers for worker records (UC-07, BR-014).
import type { IdDocumentType, TaskType, Worker } from '../../../mocks/types'

/** For search and duplicate checks: no case, accents, spaces or punctuation ("José A." → "josea"). */
export function normalise(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

export const documentTypeLabels: Record<IdDocumentType, string> = {
  DNI: 'DNI',
  NIE: 'NIE',
  NIF: 'NIF',
  passport: 'Passport',
  other: 'Other document',
}

/** ISO 3166-1 alpha-2 codes of the countries most workers come from. Unknown codes are shown as stored. */
const countryNames: Record<string, string> = {
  BG: 'Bulgaria',
  BO: 'Bolivia',
  CO: 'Colombia',
  DZ: 'Algeria',
  EC: 'Ecuador',
  ES: 'Spain',
  FR: 'France',
  GH: 'Ghana',
  GM: 'Gambia',
  GN: 'Guinea',
  IT: 'Italy',
  MA: 'Morocco',
  ML: 'Mali',
  PE: 'Peru',
  PK: 'Pakistan',
  PT: 'Portugal',
  RO: 'Romania',
  SN: 'Senegal',
  UA: 'Ukraine',
}

export function countryName(code: string | null): string | null {
  if (!code) return null
  return countryNames[code.toUpperCase()] ?? code
}

export const countryOptions = Object.entries(countryNames)
  .map(([value, label]) => ({ value, label }))
  .sort((a, b) => a.label.localeCompare(b.label, 'en'))

export function capabilityLabels(worker: Pick<Worker, 'isDriver' | 'canOperateMachinery'>): string[] {
  const labels: string[] = []
  if (worker.isDriver) labels.push('Driver')
  if (worker.canOperateMachinery) labels.push('Machinery')
  return labels
}

export const taskLabels: Record<TaskType, string> = {
  harvesting: 'Harvesting',
  machinery: 'Machinery',
  pruning: 'Pruning',
  transport: 'Transport',
  general: 'General work',
}

/** "Rafael Ortiz Campos" → "Rafael". */
export const firstName = (fullName: string) => fullName.trim().split(/\s+/)[0] ?? fullName

/** Value for a tel: link: digits and a leading +. */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`

/** 450 → "7 h 30 min"; 480 → "8 h"; 45 → "45 min". */
export function formatMinutes(total: number): string {
  const rounded = Math.round(total)
  const h = Math.floor(rounded / 60)
  const m = rounded % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
