export interface ApiUserSummary {
  id: string
  name: string
  normalisedEmail: string
  emailVerifiedAt: string | null
  accountStatus: string
  systemRole: string
}

export interface ApiPropertyGrant {
  propertyId: string
  operationCodes: string[]
}

export interface ApiMembership {
  id: string
  workspaceId: string
  workspaceName: string
  businessTimezone: string
  workspaceRole: 'owner' | 'manager'
  propertyGrants: ApiPropertyGrant[]
  availableWorkerIds: string[]
}

export interface ApiSessionValidation {
  serverTime: string
  lastValidatedAt: string
  offlineExpiresAt: string
}

export interface ApiAuthContext {
  user: ApiUserSummary
  memberships: ApiMembership[]
  sessionValidation: ApiSessionValidation
}

export interface ApiLoginResponse extends ApiAuthContext {
  sessionToken: string
  expiresAt: string
}

const TOKEN_KEY = 'olivetrack.sessionToken'
const API_PREFIX = '/api'

export function getSessionToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setSessionToken(token: string | null): void {
  try {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token)
    else window.sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // The in-memory auth provider remains usable when browser storage is unavailable.
  }
}

export class ApiError extends Error {
  readonly status: number
  readonly details?: unknown

  constructor(
    message: string,
    status: number,
    details?: unknown,
  ) {
    super(message)
    this.status = status
    this.details = details
    this.name = 'ApiError'
  }
}

async function responseError(response: Response): Promise<ApiError> {
  let details: unknown
  try {
    details = await response.json()
  } catch {
    details = undefined
  }
  const body = details && typeof details === 'object' ? (details as { message?: unknown }) : undefined
  const message = typeof body?.message === 'string'
    ? body.message
    : `Request failed (${response.status}).`
  return new ApiError(message, response.status, details)
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const token = getSessionToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')

  const response = await fetch(`${API_PREFIX}${path.startsWith('/') ? path : `/${path}`}`, {
    ...init,
    headers,
  })
  if (!response.ok) {
    const error = await responseError(response)
    if (response.status === 401 && token) window.dispatchEvent(new Event('olivetrack:auth-expired'))
    throw error
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export async function apiLogin(input: { email: string; password: string; deviceLabel?: string }): Promise<ApiLoginResponse> {
  const response = await fetch(`${API_PREFIX}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  if (!response.ok) throw await responseError(response)
  const result = await response.json() as ApiLoginResponse
  setSessionToken(result.sessionToken)
  return result
}

export function apiGetCurrentContext(): Promise<ApiAuthContext> {
  return apiRequest<ApiAuthContext>('/auth/me')
}

export async function apiLogout(): Promise<void> {
  try {
    await apiRequest<{ message: string }>('/auth/logout', { method: 'POST' })
  } finally {
    setSessionToken(null)
  }
}
