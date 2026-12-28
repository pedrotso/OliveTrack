import { useEffect, useState, type ReactNode } from 'react'
import type { User, Workspace } from '../mocks/types'
import { SessionContext, type Session } from './session'

export function SessionProvider({ users, workspaces, children }: { users: User[]; workspaces: Workspace[]; children: ReactNode }) {
  const [userId, setUserId] = useState(users[0]?.id)
  const [simulateOffline, setSimulateOffline] = useState(false)
  const [browserOnline, setBrowserOnline] = useState(navigator.onLine)

  useEffect(() => {
    const on = () => setBrowserOnline(true)
    const off = () => setBrowserOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const user = users.find((u) => u.id === userId) ?? users[0]
  const workspace = workspaces.find((w) => w.id === user?.workspaceId)
  if (!user || !workspace) throw new Error('SessionProvider needs at least one user and its workspace')

  const value: Session = {
    user,
    workspace,
    users,
    setUserId,
    online: browserOnline && !simulateOffline,
    simulateOffline,
    setSimulateOffline,
  }
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}
