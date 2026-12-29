import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Permission, User, Workspace } from '../mocks/types'
import { apiGetCurrentContext, apiLogin, apiLogout, getSessionToken, setSessionToken, type ApiAuthContext } from '../api/client'
import { SessionContext, type Session } from './session'
import { setRepository } from './repository'
import { createApiRepository } from './apiRepository'

type AuthStatus = 'checking' | 'signed-out' | 'authenticated' | 'unavailable'

interface ApiAuthValue {
  status: AuthStatus
  context: ApiAuthContext | null
  signIn: (input: { email: string; password: string }) => Promise<void>
  signOut: () => Promise<void>
}

const ApiAuthContext = createContext<ApiAuthValue | null>(null)

export function useApiAuth(): ApiAuthValue {
  const value = useContext(ApiAuthContext)
  if (!value) throw new Error('useApiAuth must be used inside ApiAuthProvider')
  return value
}

const permissionOperations: Record<Permission, string[]> = {
  'properties.manage': ['property.manage'],
  'campaigns.manage': ['campaign.create', 'campaign.coverage.manage', 'campaign.lifecycle.manage'],
  'workers.manage': ['worker.create', 'worker.update'],
  'plans.edit': ['work_plan.create', 'work_plan.edit'],
  'work.record': ['actual_work.assignment.record', 'actual_work.period.record'],
  'work.correct': ['actual_work.correct'],
  'deliveries.record': ['delivery.record', 'delivery.departure.record'],
  'deliveries.correct': ['delivery.correct', 'delivery.cancel'],
  'weighing.record': ['weighing.record'],
  'financial.view': ['indicator.financial.consult', 'ticket.full.consult'],
  'financial.edit': ['financial.entry', 'financial.correct'],
}

function sessionFromContext(context: ApiAuthContext): Session | null {
  const membership = context.memberships[0]
  if (!membership) return null
  const role = membership.workspaceRole
  const operations = new Set(membership.propertyGrants.flatMap((grant) => grant.operationCodes))
  const permissions = (Object.keys(permissionOperations) as Permission[]).filter((permission) =>
    permissionOperations[permission].some((operation) => operations.has(operation)),
  )
  const propertyScope = role === 'owner'
    ? 'all'
    : [...new Set(membership.propertyGrants.map((grant) => grant.propertyId))]
  const user: User = {
    id: context.user.id,
    workspaceId: membership.workspaceId,
    name: context.user.name,
    email: context.user.normalisedEmail,
    role,
    permissions,
    propertyScope,
  }
  const workspace: Workspace = {
    id: membership.workspaceId,
    name: membership.workspaceName,
    timezone: membership.businessTimezone,
  }
  return {
    user,
    workspace,
    users: [user],
    setUserId: () => undefined,
    online: navigator.onLine,
    simulateOffline: false,
    setSimulateOffline: () => undefined,
  }
}

export function ApiAuthProvider({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const [status, setStatus] = useState<AuthStatus>(() => enabled && getSessionToken() ? 'checking' : 'signed-out')
  const [context, setContext] = useState<ApiAuthContext | null>(null)

  useEffect(() => {
    if (!enabled || !getSessionToken()) return
    let active = true
    void apiGetCurrentContext().then((result) => {
      if (!active) return
      if (!result.memberships.length) {
        setSessionToken(null)
        setStatus('unavailable')
        return
      }
      setRepository(createApiRepository(result.memberships[0].businessTimezone))
      setContext(result)
      setStatus('authenticated')
    }).catch(() => {
      if (!active) return
      setSessionToken(null)
      setContext(null)
      setStatus('signed-out')
    })
    return () => { active = false }
  }, [enabled])

  useEffect(() => {
    const onExpired = () => {
      setSessionToken(null)
      setContext(null)
      setStatus('signed-out')
    }
    window.addEventListener('olivetrack:auth-expired', onExpired)
    return () => window.removeEventListener('olivetrack:auth-expired', onExpired)
  }, [])

  const value = useMemo<ApiAuthValue>(() => ({
    status,
    context,
    async signIn(input) {
      const result = await apiLogin({ ...input, deviceLabel: 'OliveTrack web' })
      if (!result.memberships.length) {
        setSessionToken(null)
        throw new Error('This account has no active workspace membership.')
      }
      setRepository(createApiRepository(result.memberships[0].businessTimezone))
      setContext(result)
      setStatus('authenticated')
    },
    async signOut() {
      try {
        await apiLogout()
      } finally {
        setContext(null)
        setStatus('signed-out')
      }
    },
  }), [status, context])

  const session = context ? sessionFromContext(context) : null
  return (
    <ApiAuthContext.Provider value={value}>
      {session ? <OnlineSessionProvider session={session}>{children}</OnlineSessionProvider> : children}
    </ApiAuthContext.Provider>
  )
}

function OnlineSessionProvider({ session, children }: { session: Session; children: ReactNode }) {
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
  const value = useMemo(() => ({ ...session, online: browserOnline }), [session, browserOnline])
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}
