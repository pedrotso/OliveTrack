// Synthetic development data (docs/design/plano-design-p5.md, section 5). Only loaded with
// VITE_DEV_SESSION=authenticated in the dev server. See README.md in this folder.
import type { DataRepository } from '../data/repository'
import { mockState, createStoreRepository } from './store'
import { users, workspaces } from './fixtures/users'
import type { User, Workspace } from './types'

export const mockWorkspaces: Workspace[] = workspaces

/** The 5 users of the main workspace (owner first), then the second workspace's owner. */
export const mockUsers: User[] = users

/**
 * In-memory repository seeded from the fixtures, isolated per workspace. All instances share one
 * store, driven by the functions in ./control. `latencyMs` overrides the simulated latency.
 */
export function createMockRepository(options: { latencyMs?: number } = {}): DataRepository {
  if (options.latencyMs !== undefined) mockState.latencyMs = options.latencyMs
  return createStoreRepository()
}
