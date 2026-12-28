import type { EntityKind, EntityMap, ID } from '../mocks/types'

type Extractor<K extends EntityKind> = (record: EntityMap[K]) => ID[]

type Extractors = { [K in EntityKind]: Extractor<K> }

const compact = (ids: (ID | null | undefined)[]): ID[] => ids.filter((id): id is ID => typeof id === 'string' && id.length > 0)

const EXTRACTORS: Extractors = {
  properties: () => [],
  parcels: (parcel) => compact([parcel.propertyId]),
  campaigns: (campaign) => compact(campaign.coverage.flatMap((entry) => [entry.propertyId, ...(entry.parcelIds ?? [])])),
  workers: () => [],
  plans: (plan) =>
    compact([plan.campaignId, ...plan.assignments.flatMap((assignment) => [assignment.workerId, assignment.area.propertyId, assignment.area.parcelId])]),
  attendance: (attendance) => compact([attendance.workerId]),
  workPeriods: (period) => compact([period.campaignId, period.workerId, period.area.propertyId, period.area.parcelId]),
  deliveries: (delivery) =>
    compact([delivery.campaignId, delivery.driverWorkerId, ...delivery.sources.flatMap((source) => [source.area.propertyId, source.area.parcelId])]),
  tickets: (ticket) => compact([ticket.deliveryId]),
  analyses: (analysis) => compact([analysis.deliveryId]),
  values: (value) => compact([value.ticketId]),
  files: () => [],
}

export function referencesOf<K extends EntityKind>(kind: K, record: EntityMap[K]): ID[] {
  const extract = EXTRACTORS[kind] as Extractor<K>
  return [...new Set(extract(record))]
}
