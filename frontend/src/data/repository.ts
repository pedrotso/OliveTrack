import type { EntityKind, EntityMap, ID } from '../mocks/types'

/**
 * The only way screens read and write business data. The mock repository (src/mocks) implements it
 * today; the API and offline outbox (P3.3, P4.2) implement it later without changing the screens.
 */
export interface DataRepository {
  list<K extends EntityKind>(workspaceId: ID, kind: K): Promise<EntityMap[K][]>
  get<K extends EntityKind>(workspaceId: ID, kind: K, id: ID): Promise<EntityMap[K] | undefined>
  /** Inserts or replaces by id. Returns the stored record with its new revision and sync state. */
  save<K extends EntityKind>(workspaceId: ID, kind: K, record: EntityMap[K]): Promise<EntityMap[K]>
  remove<K extends EntityKind>(workspaceId: ID, kind: K, id: ID): Promise<void>
}

let current: DataRepository | null = null

export function setRepository(repository: DataRepository) {
  current = repository
}

export function getRepository(): DataRepository {
  if (!current) throw new Error('No data repository configured')
  return current
}
