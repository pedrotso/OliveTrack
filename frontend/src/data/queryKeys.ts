import type { EntityKind, ID } from '../mocks/types'

// Every key starts with the workspace, so no cached read can leak between workspaces (P5.1 acceptance).
export const queryKeys = {
  workspace: (workspaceId: ID) => ['ws', workspaceId] as const,
  list: (workspaceId: ID, kind: EntityKind) => ['ws', workspaceId, kind] as const,
  record: (workspaceId: ID, kind: EntityKind, id: ID) => ['ws', workspaceId, kind, id] as const,
}
