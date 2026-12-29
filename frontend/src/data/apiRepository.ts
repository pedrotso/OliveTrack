import type {
  P5Campaign,
  P5CampaignCreate,
  P5CampaignCoverage,
  P5CampaignUpdate,
  P5Parcel,
  P5Property,
  P5PropertyUpdate,
  P5Worker,
  P5WorkerCreate,
  P5WorkerUpdate,
  P5WorkPlan,
  P5WorkPlanSave,
} from '@app/shared'
import { apiRequest } from '../api/client'
import { formatTime, instantAt } from '../lib/format'
import { addDays } from '../features/planning/lib/dates'
import type { Campaign, CampaignCoverage, EntityKind, EntityMap, ID, Parcel, PlanAssignment, Property, Worker, WorkPlan } from '../mocks/types'
import type { DataRepository } from './repository'

/** A domain is deliberately unavailable until its server API exists. */
export class ApiDomainUnavailableError extends Error {
  constructor(kind: EntityKind, action: string) {
    super(`The authenticated API does not support ${action} for '${kind}' yet.`)
    this.name = 'ApiDomainUnavailableError'
  }
}

const pathFor = (workspaceId: ID, resource: string) => `/workspace/${workspaceId}/${resource}`
const json = (method: string, value?: unknown): RequestInit => ({
  method,
  ...(value === undefined ? {} : { body: JSON.stringify(value) }),
})

function fromPlan(row: P5WorkPlan, timeZone: string): WorkPlan {
  const assignments: PlanAssignment[] = row.assignments.flatMap<PlanAssignment>((assignment) => {
    const area = { propertyId: assignment.propertyId, parcelId: assignment.parcelId }
    const breaks = assignment.breaks.map((pause) => ({
      start: formatTime(pause.breakStart, timeZone),
      end: formatTime(pause.breakEnd, timeZone),
      countsAsWork: pause.countsAsWork,
    }))
    if (!assignment.periods.length) return [{ workerId: assignment.workerId, area, task: null, start: null, end: null, breakMinutes: breaks.length ? breakMinutes(breaks) : null, breaks }]
    return assignment.periods.map((period, index) => {
      const start = formatTime(period.plannedStart, timeZone)
      const end = formatTime(period.plannedEnd, timeZone)
      return {
        workerId: assignment.workerId,
        area,
        task: period.taskCode,
        start,
        end,
        breakMinutes: index === 0 && breaks.length ? breakMinutes(breaks) : null,
        breaks: index === 0 ? breaks : [],
      }
    })
  })
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    revision: row.revision,
    updatedAt: row.updatedAt,
    sync: 'accepted',
    campaignId: row.campaignId,
    date: row.workDate,
    assignments,
  }
}

function breakMinutes(breaks: PlanAssignment['breaks']): number {
  return breaks.reduce((total, pause) => {
    const [sh, sm] = pause.start.split(':').map(Number)
    const [eh, em] = pause.end.split(':').map(Number)
    let duration = eh * 60 + em - sh * 60 - sm
    if (duration <= 0) duration += 1440
    return total + duration
  }, 0)
}

function toPlanSave(plan: WorkPlan, timeZone: string): P5WorkPlanSave {
  const groups = new Map<string, { workerId: ID; propertyId: ID; parcelId: ID | null; periods: P5WorkPlanSave['assignments'][number]['periods']; breaks: P5WorkPlanSave['assignments'][number]['breaks'] }>()
  for (const assignment of plan.assignments) {
    const key = `${assignment.workerId}:${assignment.area.propertyId}:${assignment.area.parcelId ?? ''}`
    const group = groups.get(key) ?? { workerId: assignment.workerId, propertyId: assignment.area.propertyId, parcelId: assignment.area.parcelId, periods: [], breaks: [] }
    if (assignment.start && assignment.end) {
      const startDate = plan.date
      const endDate = assignment.end <= assignment.start ? addDays(plan.date, 1) : plan.date
      group.periods.push({ plannedStart: instantAt(startDate, assignment.start, timeZone), plannedEnd: instantAt(endDate, assignment.end, timeZone), captureTimezone: timeZone, taskCode: assignment.task })
    }
    for (const pause of assignment.breaks) {
      const shiftEndDate = assignment.start && assignment.end && assignment.end <= assignment.start ? addDays(plan.date, 1) : plan.date
      let pauseStartDate = plan.date
      if (assignment.start && pause.start < assignment.start) pauseStartDate = addDays(plan.date, 1)
      let pauseEndDate = pause.end <= pause.start ? addDays(pauseStartDate, 1) : pauseStartDate
      if (pauseEndDate > shiftEndDate) pauseEndDate = shiftEndDate
      const candidate = { breakStart: instantAt(pauseStartDate, pause.start, timeZone), breakEnd: instantAt(pauseEndDate, pause.end, timeZone), captureTimezone: timeZone, countsAsWork: pause.countsAsWork }
      if (!group.breaks.some((item) => item.breakStart === candidate.breakStart && item.breakEnd === candidate.breakEnd && item.countsAsWork === candidate.countsAsWork)) group.breaks.push(candidate)
    }
    groups.set(key, group)
  }
  return { baseRevision: plan.revision === 0 ? null : plan.revision, assignments: [...groups.values()] }
}

function fromDecimal(value: string | null): number | null {
  if (value === null) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function toDecimal(value: number | null): string | null {
  return value === null ? null : String(value)
}

function toProperty(row: P5Property): Property {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    revision: row.revision,
    updatedAt: row.updatedAt,
    sync: 'accepted',
    name: row.name,
    municipality: row.textualLocation,
    declaredAreaHa: fromDecimal(row.declaredAreaHa),
    oliveVarieties: row.oliveVarieties,
    archived: row.archivedAt !== null,
    notes: null,
  }
}

function toParcel(row: P5Parcel): Parcel {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    revision: row.revision,
    updatedAt: row.updatedAt,
    sync: 'accepted',
    propertyId: row.propertyId,
    name: row.name,
    declaredAreaHa: fromDecimal(row.declaredAreaHa),
    variety: row.oliveVarieties?.[0] ?? null,
    varieties: row.oliveVarieties,
    archived: row.archivedAt !== null,
  }
}

function toCampaign(row: P5Campaign): Campaign {
  const byProperty = new Map<ID, ID[] | null>()
  for (const item of row.coverage) {
    if (item.parcelId === null) byProperty.set(item.propertyId, null)
    else {
      const current = byProperty.get(item.propertyId)
      if (current !== null) byProperty.set(item.propertyId, [...(current ?? []), item.parcelId])
    }
  }
  const coverage: CampaignCoverage[] = [...byProperty].map(([propertyId, parcelIds]) => ({ propertyId, parcelIds }))
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    revision: row.revision,
    updatedAt: row.updatedAt,
    sync: 'accepted',
    name: row.name,
    status: row.lifecycleStatus,
    plannedStart: row.plannedStartDate,
    plannedEnd: null,
    actualStart: row.actualStartDate,
    actualEnd: row.actualEndDate,
    coverage,
    archived: row.archivedAt !== null,
  }
}

function fromCoverage(coverage: CampaignCoverage[]): P5CampaignCoverage[] {
  const rows: P5CampaignCoverage[] = []
  for (const { propertyId, parcelIds } of coverage) {
    if (parcelIds === null || parcelIds.length === 0) rows.push({ propertyId, parcelId: null })
    else for (const parcelId of parcelIds) rows.push({ propertyId, parcelId })
  }
  return rows
}

function originalIdType(worker: P5Worker): Worker['idDocumentType'] {
  if (worker.officialIdType === 'dni') return 'DNI'
  if (worker.officialIdType === 'nie') return 'NIE'
  const description = worker.officialIdDescription?.toLowerCase() ?? ''
  if (description.includes('passport')) return 'passport'
  if (description.includes('nif')) return 'NIF'
  return 'other'
}

function toWorker(row: P5Worker): Worker {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    revision: row.revision,
    updatedAt: row.updatedAt,
    sync: 'accepted',
    fullName: row.fullName,
    phone: row.telephone,
    idNumber: row.officialIdNumber,
    idDocumentType: originalIdType(row),
    country: row.officialIdCountry,
    notes: row.notes,
    isDriver: false,
    canOperateMachinery: row.canOperateMachinery,
    active: row.archivedAt === null,
  }
}

function workerInput(record: Worker): Omit<P5WorkerCreate, 'notes'> & { notes: string | null } {
  if (!record.phone?.trim()) throw new Error('A worker phone number is required by the server.')
  if (!record.idNumber?.trim()) throw new Error('An official ID number is required by the server.')
  if (!record.country?.trim()) throw new Error('An issuing country is required by the server.')
  if (!record.idDocumentType) throw new Error('An official ID type is required by the server.')
  if (record.isDriver) throw new Error('Driver capability is recorded on transport, not on the worker profile.')

  const other = record.idDocumentType === 'passport' || record.idDocumentType === 'NIF' || record.idDocumentType === 'other'
  return {
    fullName: record.fullName,
    telephone: record.phone.trim(),
    officialIdType: other ? 'other' : record.idDocumentType === 'NIE' ? 'nie' : 'dni',
    officialIdCountry: record.country.trim(),
    officialIdNumber: record.idNumber.trim(),
    officialIdDescription: other ? (record.idDocumentType === 'other' ? 'Other' : record.idDocumentType) : null,
    fiscalId: null,
    capabilityDescription: null,
    notes: record.notes ?? null,
    canOperateMachinery: record.canOperateMachinery,
  }
}

function ensureNoUnsupportedPropertyNotes(record: Property) {
  if (!record.municipality?.trim()) throw new Error('A property location is required by the server.')
  if (record.notes?.trim()) {
    throw new Error('Property notes are not part of the current database contract. Remove them before saving.')
  }
}

export function createApiRepository(timeZone = 'UTC'): DataRepository {
  async function listPlans(workspaceId: ID): Promise<WorkPlan[]> {
    const rows = await apiRequest<P5WorkPlan[]>(pathFor(workspaceId, 'plans'))
    return rows.map((row) => fromPlan(row, timeZone))
  }

  async function listProperties(workspaceId: ID): Promise<Property[]> {
    const rows = await apiRequest<P5Property[]>(pathFor(workspaceId, 'properties'))
    return rows.map(toProperty)
  }

  async function listParcels(workspaceId: ID): Promise<Parcel[]> {
    const properties = await listProperties(workspaceId)
    const collections = await Promise.all(
      properties.map((property) => apiRequest<P5Parcel[]>(pathFor(workspaceId, `properties/${property.id}/parcels`))),
    )
    return collections.flat().map(toParcel)
  }

  async function listCampaigns(workspaceId: ID): Promise<Campaign[]> {
    const rows = await apiRequest<P5Campaign[]>(pathFor(workspaceId, 'campaigns'))
    return rows.map(toCampaign)
  }

  async function listWorkers(workspaceId: ID): Promise<Worker[]> {
    const rows = await apiRequest<P5Worker[]>(pathFor(workspaceId, 'workers'))
    return rows.map(toWorker)
  }

  async function getProperty(workspaceId: ID, id: ID): Promise<Property | undefined> {
    try {
      return toProperty(await apiRequest<P5Property>(pathFor(workspaceId, `properties/${id}`)))
    } catch (error) {
      if (isNotFound(error)) return undefined
      throw error
    }
  }

  async function getCampaign(workspaceId: ID, id: ID): Promise<Campaign | undefined> {
    try {
      return toCampaign(await apiRequest<P5Campaign>(pathFor(workspaceId, `campaigns/${id}`)))
    } catch (error) {
      if (isNotFound(error)) return undefined
      throw error
    }
  }

  async function getWorker(workspaceId: ID, id: ID): Promise<Worker | undefined> {
    try {
      return toWorker(await apiRequest<P5Worker>(pathFor(workspaceId, `workers/${id}`)))
    } catch (error) {
      if (isNotFound(error)) return undefined
      throw error
    }
  }

  return {
    async list<K extends EntityKind>(workspaceId: ID, kind: K): Promise<EntityMap[K][]> {
      if (kind === 'properties') return (await listProperties(workspaceId)) as EntityMap[K][]
      if (kind === 'parcels') return (await listParcels(workspaceId)) as EntityMap[K][]
      if (kind === 'campaigns') return (await listCampaigns(workspaceId)) as EntityMap[K][]
      if (kind === 'workers') return (await listWorkers(workspaceId)) as EntityMap[K][]
      if (kind === 'plans') return (await listPlans(workspaceId)) as EntityMap[K][]
      throw new ApiDomainUnavailableError(kind, 'list')
    },

    async get<K extends EntityKind>(workspaceId: ID, kind: K, id: ID): Promise<EntityMap[K] | undefined> {
      if (kind === 'properties') return (await getProperty(workspaceId, id)) as EntityMap[K] | undefined
      if (kind === 'campaigns') return (await getCampaign(workspaceId, id)) as EntityMap[K] | undefined
      if (kind === 'workers') return (await getWorker(workspaceId, id)) as EntityMap[K] | undefined
      if (kind === 'parcels') return ((await listParcels(workspaceId)).find((parcel) => parcel.id === id)) as EntityMap[K] | undefined
      if (kind === 'plans') return ((await listPlans(workspaceId)).find((plan) => plan.id === id)) as EntityMap[K] | undefined
      throw new ApiDomainUnavailableError(kind, 'read')
    },

    async save<K extends EntityKind>(workspaceId: ID, kind: K, value: EntityMap[K]): Promise<EntityMap[K]> {
      if (kind === 'properties') {
        const record = value as Property
        ensureNoUnsupportedPropertyNotes(record)
        const body = {
          name: record.name,
          textualLocation: record.municipality!.trim(),
          declaredAreaHa: toDecimal(record.declaredAreaHa),
          oliveVarieties: record.oliveVarieties ?? null,
        }
        if (record.revision === 0) {
          return toProperty(await apiRequest<P5Property>(pathFor(workspaceId, 'properties'), json('POST', body))) as EntityMap[K]
        }
        if (record.archived) {
          return toProperty(await apiRequest<P5Property>(pathFor(workspaceId, `properties/${record.id}/archive`), json('POST', { baseRevision: record.revision }))) as EntityMap[K]
        }
        const current = await getProperty(workspaceId, record.id)
        if (current?.archived) throw new Error('Property reactivation is not exposed by the current API.')
        const patch: P5PropertyUpdate = { baseRevision: record.revision, ...body }
        return toProperty(await apiRequest<P5Property>(pathFor(workspaceId, `properties/${record.id}`), json('PATCH', patch))) as EntityMap[K]
      }

      if (kind === 'parcels') {
        const record = value as Parcel
        const body = {
          name: record.name,
          declaredAreaHa: toDecimal(record.declaredAreaHa),
          oliveVarieties:
            record.varieties && record.variety === record.varieties[0]
              ? record.varieties
              : record.variety?.trim()
                ? [record.variety.trim()]
                : null,
        }
        if (record.revision === 0) {
          return toParcel(await apiRequest<P5Parcel>(pathFor(workspaceId, `properties/${record.propertyId}/parcels`), json('POST', body))) as EntityMap[K]
        }
        if (record.archived) {
          return toParcel(await apiRequest<P5Parcel>(pathFor(workspaceId, `properties/${record.propertyId}/parcels/${record.id}/archive`), json('POST', { baseRevision: record.revision }))) as EntityMap[K]
        }
        const current = (await listParcels(workspaceId)).find((parcel) => parcel.id === record.id)
        if (current?.archived) throw new Error('Parcel reactivation is not exposed by the current API.')
        const patch = { baseRevision: record.revision, ...body }
        return toParcel(await apiRequest<P5Parcel>(pathFor(workspaceId, `properties/${record.propertyId}/parcels/${record.id}`), json('PATCH', patch))) as EntityMap[K]
      }

      if (kind === 'campaigns') {
        const record = value as Campaign
        if (record.archived) throw new Error('Campaign archive is not exposed by the current API.')
        const coverage = fromCoverage(record.coverage)
        if (record.revision === 0) {
          const body: P5CampaignCreate = {
            name: record.name,
            plannedStartDate: record.plannedStart,
            coverage,
          }
          return toCampaign(await apiRequest<P5Campaign>(pathFor(workspaceId, 'campaigns'), json('POST', body))) as EntityMap[K]
        }

        const current = await getCampaign(workspaceId, record.id)
        if (!current) throw new Error('Campaign no longer exists or is not accessible.')
        if (current.status !== record.status) {
          if (current.status === 'planned' && record.status === 'in_progress' && record.actualStart) {
            return toCampaign(await apiRequest<P5Campaign>(pathFor(workspaceId, `campaigns/${record.id}/start`), json('POST', {
              baseRevision: record.revision,
              actualStartDate: record.actualStart,
            }))) as EntityMap[K]
          }
          if (current.status === 'in_progress' && record.status === 'closed' && record.actualEnd) {
            return toCampaign(await apiRequest<P5Campaign>(pathFor(workspaceId, `campaigns/${record.id}/close`), json('POST', {
              baseRevision: record.revision,
              actualEndDate: record.actualEnd,
            }))) as EntityMap[K]
          }
          throw new Error(`The API does not support campaign transition ${current.status} → ${record.status}.`)
        }
        const patch: P5CampaignUpdate = {
          baseRevision: record.revision,
          name: record.name,
          plannedStartDate: record.plannedStart,
          coverage,
        }
        return toCampaign(await apiRequest<P5Campaign>(pathFor(workspaceId, `campaigns/${record.id}`), json('PATCH', patch))) as EntityMap[K]
      }

      if (kind === 'workers') {
        const record = value as Worker
        if (record.revision === 0) {
          if (!record.active) throw new Error('Create an active worker first; the API does not support creating an archived worker.')
          const body: P5WorkerCreate = workerInput(record)
          const created = toWorker(await apiRequest<P5Worker>(pathFor(workspaceId, 'workers'), json('POST', body)))
          return created as EntityMap[K]
        }
        const current = await getWorker(workspaceId, record.id)
        if (!current) throw new Error('Worker no longer exists or is not accessible.')
        if (current.active && !record.active) {
          return toWorker(await apiRequest<P5Worker>(pathFor(workspaceId, `workers/${record.id}/archive`), json('POST', { baseRevision: record.revision }))) as EntityMap[K]
        }
        if (!current.active && record.active) throw new Error('Worker reactivation is not exposed by the current API.')
        const body: P5WorkerUpdate = { baseRevision: record.revision, ...workerInput(record) }
        return toWorker(await apiRequest<P5Worker>(pathFor(workspaceId, `workers/${record.id}`), json('PATCH', body))) as EntityMap[K]
      }

      if (kind === 'plans') {
        const record = value as WorkPlan
        const body = toPlanSave(record, timeZone)
        const row = await apiRequest<P5WorkPlan>(pathFor(workspaceId, `campaigns/${record.campaignId}/plans/${record.date}`), json('PUT', body))
        return fromPlan(row, timeZone) as EntityMap[K]
      }

      throw new ApiDomainUnavailableError(kind, 'write')
    },

    async remove<K extends EntityKind>(workspaceId: ID, kind: K, id: ID): Promise<void> {
      void workspaceId
      void id
      throw new ApiDomainUnavailableError(kind, 'hard delete')
    },
  }
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'status' in error && (error as { status?: unknown }).status === 404
}
