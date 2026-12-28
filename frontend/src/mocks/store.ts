// In-memory store behind the mock repository, one set of collections per workspace. Built lazily
// from the fixtures (dates relative to today) so importing this module has no side effects.
import type { DataRepository } from '../data/repository'
import type { EntityKind, EntityMap, ID } from './types'
import { buildCampaigns } from './fixtures/campaigns'
import { createContext } from './fixtures/context'
import { buildAnalyses, buildDeliveries, buildTickets, buildValues } from './fixtures/deliveries'
import { buildFiles } from './fixtures/files'
import { buildPlans } from './fixtures/plans'
import { buildParcels, buildProperties } from './fixtures/properties'
import { buildAttendance, buildWorkPeriods } from './fixtures/work'
import { buildWorkers } from './fixtures/workers'

export type AnyRecord = EntityMap[EntityKind]
type Collections = { [K in EntityKind]: EntityMap[K][] }
type Dataset = Map<ID, Collections>

export const mockState = {
  online: true,
  latencyMs: import.meta.env.MODE === 'test' ? 0 : 250,
  dataset: null as Promise<Dataset> | null,
}

const emptyCollections = (): Collections => ({
  properties: [], parcels: [], campaigns: [], workers: [], plans: [], attendance: [],
  workPeriods: [], deliveries: [], tickets: [], analyses: [], values: [], files: [],
})

async function buildDataset(): Promise<Dataset> {
  const ctx = createContext()
  const all: Collections = {
    properties: buildProperties(ctx),
    parcels: buildParcels(ctx),
    campaigns: buildCampaigns(ctx),
    workers: buildWorkers(ctx),
    plans: buildPlans(ctx),
    attendance: buildAttendance(ctx),
    workPeriods: buildWorkPeriods(ctx),
    deliveries: buildDeliveries(ctx),
    tickets: buildTickets(ctx),
    analyses: buildAnalyses(ctx),
    values: buildValues(ctx),
    files: await buildFiles(),
  }
  const byWorkspace: Dataset = new Map()
  for (const kind of Object.keys(all) as EntityKind[]) {
    for (const record of all[kind] as AnyRecord[]) {
      if (!byWorkspace.has(record.workspaceId)) byWorkspace.set(record.workspaceId, emptyCollections())
      ;(byWorkspace.get(record.workspaceId)![kind] as AnyRecord[]).push(record)
    }
  }
  return byWorkspace
}

function dataset(): Promise<Dataset> {
  mockState.dataset ??= buildDataset()
  return mockState.dataset
}

export async function collectionsFor(workspaceId: ID): Promise<Collections> {
  const data = await dataset()
  let collections = data.get(workspaceId)
  if (!collections) {
    collections = emptyCollections()
    data.set(workspaceId, collections)
  }
  return collections
}

/** Every stored record of every workspace, for the sync simulation. */
export async function allRecords(): Promise<AnyRecord[]> {
  const data = await dataset()
  return [...data.values()].flatMap((c) => Object.values(c).flat() as AnyRecord[])
}

export const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

// Callers get copies, so nothing outside the store can change stored records by accident.
const copy = <T>(value: T): T => structuredClone(value)

export function createStoreRepository(): DataRepository {
  const rows = async <K extends EntityKind>(workspaceId: ID, kind: K) => {
    await delay(mockState.latencyMs)
    return (await collectionsFor(workspaceId))[kind] as EntityMap[K][]
  }
  return {
    async list(workspaceId, kind) {
      return copy(await rows(workspaceId, kind))
    },
    async get(workspaceId, kind, id) {
      const found = (await rows(workspaceId, kind)).find((r) => r.id === id)
      return found && copy(found)
    },
    async save(workspaceId, kind, record) {
      if (record.workspaceId !== workspaceId) throw new Error('Record belongs to another workspace')
      const list = await rows(workspaceId, kind)
      const index = list.findIndex((r) => r.id === record.id)
      const previous = index >= 0 ? list[index] : undefined
      let stored: typeof record = copy(record)
      if ('revision' in stored) {
        const revision = previous && 'revision' in previous ? previous.revision : 0
        stored = { ...stored, revision: revision + 1, updatedAt: new Date().toISOString(), sync: mockState.online ? 'accepted' : 'local' }
      } else if (kind === 'files') {
        stored = { ...stored, upload: mockState.online ? 'uploaded' : 'pending' }
      }
      if (index >= 0) list[index] = stored
      else list.push(stored)
      return copy(stored)
    },
    async remove(workspaceId, kind, id) {
      const list = await rows(workspaceId, kind)
      const index = list.findIndex((r) => r.id === id)
      if (index >= 0) list.splice(index, 1)
    },
  }
}
