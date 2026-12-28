import { useMemo } from 'react'
import { useList } from '../../../data/hooks'
import type { Analysis, CooperativeValue, Delivery, EvidenceFile, ID, WeighingTicket, Worker } from '../../../mocks/types'
import type { Lookups } from './deliveryData'

export interface DeliveryData extends Lookups {
  deliveries: Delivery[]
  workers: Map<ID, Worker>
  workerList: Worker[]
  ticketByDelivery: Map<ID, WeighingTicket>
  analysisByDelivery: Map<ID, Analysis>
  valueByTicket: Map<ID, CooperativeValue>
  files: Map<ID, EvidenceFile>
}

const byId = <T extends { id: ID }>(rows: T[] | undefined) => new Map((rows ?? []).map((r) => [r.id, r]))

/**
 * Everything the delivery screens read, as lookup maps. Lists are read whole (not by record) so that a
 * save, which refreshes the list, is visible everywhere at once.
 */
export function useDeliveryData() {
  const queries = {
    deliveries: useList('deliveries'),
    tickets: useList('tickets'),
    analyses: useList('analyses'),
    values: useList('values'),
    files: useList('files'),
    properties: useList('properties'),
    parcels: useList('parcels'),
    workers: useList('workers'),
  }
  const all = Object.values(queries)
  const isLoading = all.some((q) => q.isPending)
  const isError = all.some((q) => q.isError)
  const refetch = () => all.filter((q) => q.isError).forEach((q) => void q.refetch())

  const { deliveries, tickets, analyses, values, files, properties, parcels, workers } = queries
  const data = useMemo<DeliveryData>(
    () => ({
      deliveries: deliveries.data ?? [],
      properties: byId(properties.data),
      parcels: byId(parcels.data),
      workers: byId(workers.data),
      workerList: workers.data ?? [],
      ticketByDelivery: new Map((tickets.data ?? []).map((t) => [t.deliveryId, t])),
      analysisByDelivery: new Map((analyses.data ?? []).map((a) => [a.deliveryId, a])),
      valueByTicket: new Map((values.data ?? []).map((v) => [v.ticketId, v])),
      files: byId(files.data),
    }),
    [deliveries.data, tickets.data, analyses.data, values.data, files.data, properties.data, parcels.data, workers.data],
  )

  return { data, isLoading, isError, refetch, parcelList: parcels.data ?? [] }
}
