// Pure helpers for the delivery screens (UC-15 to UC-18). No React here.
import type {
  Campaign,
  CollectionOrigin,
  Delivery,
  EvidenceFile,
  ID,
  Parcel,
  Property,
  User,
  WeighingTicket,
  WorkArea,
} from '../../../mocks/types'

const pad = (n: number) => String(n).padStart(2, '0')

/** Device-local business date 'YYYY-MM-DD' of an instant (or of now). */
export function localDate(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Device-local 'HH:MM' (or 'HH:MM:SS' with seconds) of an instant (or of now). */
export function localTime(iso?: string | null, seconds = false): string {
  const d = iso ? new Date(iso) : new Date()
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return seconds ? `${hm}:${pad(d.getSeconds())}` : hm
}

/** Local date and wall-clock time → ISO instant; null when either is missing. */
export function toInstant(date: string, time: string): string | null {
  if (!date || !time) return null
  const value = new Date(`${date}T${time.length === 5 ? `${time}:00` : time}`)
  return Number.isNaN(value.getTime()) ? null : value.toISOString()
}

export const originLabels: Record<CollectionOrigin, string> = {
  tree: 'Tree',
  ground: 'Ground',
  mixed: 'Mixed',
}

export interface Lookups {
  properties: Map<ID, Property>
  parcels: Map<ID, Parcel>
}

/** "Cortijo La Loma · Loma Alta", or "Cortijo La Loma (whole property)". */
export function areaLabel(area: WorkArea, { properties, parcels }: Lookups): string {
  const property = properties.get(area.propertyId)?.name ?? 'Unknown property'
  if (!area.parcelId) return `${property} (whole property)`
  return `${property} · ${parcels.get(area.parcelId)?.name ?? 'Unknown parcel'}`
}

export const areaKey = (area: WorkArea) => `${area.propertyId}|${area.parcelId ?? ''}`

export function parseAreaKey(key: string): WorkArea {
  const [propertyId, parcelId] = key.split('|')
  return { propertyId, parcelId: parcelId || null }
}

export function inScope(user: User, propertyId: ID): boolean {
  return user.propertyScope === 'all' || user.propertyScope.includes(propertyId)
}

/** A trip is visible when at least one of its sources is on a property in the user's scope. */
export function deliveryInScope(user: User, delivery: Delivery): boolean {
  return user.propertyScope === 'all' || delivery.sources.some((s) => inScope(user, s.area.propertyId))
}

export interface AreaOption {
  key: string
  label: string
  area: WorkArea
  /** Variety of the parcel, to prefill the source. */
  variety: string | null
}

/** Areas the campaign covers and the user may act on: whole properties and their active parcels. */
export function coverageOptions(campaign: Campaign, user: User, lookups: Lookups, allParcels: Parcel[]): AreaOption[] {
  const options: AreaOption[] = []
  for (const coverage of campaign.coverage) {
    if (!inScope(user, coverage.propertyId)) continue
    const parcelIds =
      coverage.parcelIds ??
      allParcels.filter((p) => p.propertyId === coverage.propertyId && !p.archived).map((p) => p.id)
    if (coverage.parcelIds === null) {
      const area = { propertyId: coverage.propertyId, parcelId: null }
      options.push({ key: areaKey(area), label: areaLabel(area, lookups), area, variety: null })
    }
    for (const parcelId of parcelIds) {
      const area = { propertyId: coverage.propertyId, parcelId }
      options.push({ key: areaKey(area), label: areaLabel(area, lookups), area, variety: lookups.parcels.get(parcelId)?.variety ?? null })
    }
  }
  return options
}

/** Paths of the delivery screens. */
export const paths = {
  list: '/app/deliveries',
  new: '/app/deliveries/new',
  detail: (id: ID) => `/app/deliveries/${id}`,
  edit: (id: ID) => `/app/deliveries/${id}/edit`,
  arrival: (id: ID) => `/app/deliveries/${id}/arrival`,
  ticket: (id: ID) => `/app/deliveries/${id}/ticket`,
  analysis: (id: ID) => `/app/deliveries/${id}/analysis`,
  value: (id: ID) => `/app/deliveries/${id}/value`,
  newWorker: '/app/workers/new',
  reopenCampaign: (id: ID) => `/app/campaigns/${id}/close`,
}

/** BR-038: only Delivered, non-cancelled trips count towards totals. */
export const counts = (delivery: Delivery) => delivery.status === 'delivered'

/** Seconds between processing start and end, or null when either is unknown. */
export function elapsedSeconds(start: string | null, end: string | null): number | null {
  if (!start || !end) return null
  return Math.round((new Date(end).getTime() - new Date(start).getTime()) / 1000)
}

/** UC-16 A7: printed duration that does not match start–end is flagged, both values kept. */
export function durationMismatch(ticket: Pick<WeighingTicket, 'processingStart' | 'processingEnd' | 'printedDurationSec'>): number | null {
  const elapsed = elapsedSeconds(ticket.processingStart, ticket.processingEnd)
  if (elapsed === null || ticket.printedDurationSec === null) return null
  return elapsed !== ticket.printedDurationSec ? elapsed : null
}

export function nextTripNumber(deliveries: Delivery[], campaignId: ID): number {
  return deliveries.filter((d) => d.campaignId === campaignId).reduce((max, d) => Math.max(max, d.tripNumber), 0) + 1
}

const sizeFormat = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 1 })

/** 23943 → "23,4 KB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${sizeFormat.format(bytes / 1024)} KB`
  return `${sizeFormat.format(bytes / (1024 * 1024))} MB`
}

export const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024

const mimeByExtension: Record<string, EvidenceFile['mimeType']> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
}

/** BR-044: PDF, JPG or PNG up to 10 MB. Returns the MIME type, or an error message. */
export function checkEvidence(file: File): { mimeType: EvidenceFile['mimeType'] } | { error: string } {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  const allowed: string[] = ['application/pdf', 'image/jpeg', 'image/png']
  const mimeType = allowed.includes(file.type) ? (file.type as EvidenceFile['mimeType']) : mimeByExtension[extension]
  if (!mimeType) return { error: `${file.name} is not a PDF, JPG or PNG file.` }
  if (file.size > MAX_EVIDENCE_BYTES) return { error: `${file.name} is ${formatBytes(file.size)}. Files can be up to 10 MB.` }
  return { mimeType }
}
