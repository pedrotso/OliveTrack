// Synthetic development data. Owned by the mock-data work package (A4): it replaces these
// minimal placeholders with the full dataset from docs/design/plano-design-p5.md, section 5.
import type { DataRepository } from '../data/repository'
import type { EntityKind, EntityMap, ID, User, Workspace } from './types'

export const mockWorkspaces: Workspace[] = [
  { id: 'ws-olivar-norte', name: 'Olivar del Norte', timezone: 'Europe/Madrid' },
]

export const mockUsers: User[] = [
  {
    id: 'user-owner',
    workspaceId: 'ws-olivar-norte',
    name: 'Owner (placeholder)',
    email: 'owner@example.test',
    role: 'owner',
    permissions: [],
    propertyScope: 'all',
  },
]

type Store = Record<EntityKind, SyncRecord[]>
type SyncRecord = { id: ID }

const emptyStore = (): Store => ({
  properties: [], parcels: [], campaigns: [], workers: [], plans: [], attendance: [],
  workPeriods: [], deliveries: [], tickets: [], analyses: [], values: [], files: [],
})

/** In-memory repository. Records saved here stay on the device until "sent" (sync 'local'). */
export function createMockRepository(): DataRepository {
  const stores = new Map<ID, Store>()
  const storeFor = (workspaceId: ID) => {
    if (!stores.has(workspaceId)) stores.set(workspaceId, emptyStore())
    return stores.get(workspaceId)!
  }
  return {
    async list<K extends EntityKind>(workspaceId: ID, kind: K) {
      return [...storeFor(workspaceId)[kind]] as EntityMap[K][]
    },
    async get<K extends EntityKind>(workspaceId: ID, kind: K, id: ID) {
      return storeFor(workspaceId)[kind].find((r) => r.id === id) as EntityMap[K] | undefined
    },
    async save<K extends EntityKind>(workspaceId: ID, kind: K, record: EntityMap[K]) {
      const rows = storeFor(workspaceId)[kind]
      const index = rows.findIndex((r) => r.id === record.id)
      if (index >= 0) rows[index] = record
      else rows.push(record)
      return record
    },
    async remove(workspaceId, kind, id) {
      const store = storeFor(workspaceId)
      store[kind] = store[kind].filter((r) => r.id !== id)
    },
  }
}
