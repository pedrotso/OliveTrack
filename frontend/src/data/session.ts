import { createContext, useContext } from 'react'
import type { Permission, User, Workspace } from '../mocks/types'

/**
 * Who is signed in and in which workspace. P4.1 replaces the source of these values; the mock
 * data (src/mocks) supplies them in development. `simulateOffline` is set by the dev toolbar.
 */
export interface Session {
  user: User
  workspace: Workspace
  users: User[]
  setUserId: (id: string) => void
  online: boolean
  simulateOffline: boolean
  setSimulateOffline: (value: boolean) => void
}

export const SessionContext = createContext<Session | null>(null)

export function useSession(): Session {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession must be used inside SessionProvider')
  return session
}

/** The owner can do everything; managers only what was granted. */
export function can(user: User, permission: Permission): boolean {
  return user.role === 'owner' || user.permissions.includes(permission)
}

export function usePermission(permission: Permission): boolean {
  return can(useSession().user, permission)
}
