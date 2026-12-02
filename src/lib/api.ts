import { CSRF_HEADER, type ApiErrorBody } from '@/shared'
import { useSession } from '@/stores/session'
import { ApiError } from './api-error'
import { peekQueryClient } from './query-client'

export { ApiError, isApiError } from './api-error'

type ApiInit = RequestInit & { json?: unknown }

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/** Auth calls whose 401 is an answer, not an expired session: never refreshed. */
const NO_REFRESH = ['/auth/login', '/auth/refresh', '/auth/logout', '/auth/forgot-password', '/auth/reset-password']
const skipsRefresh = (path: string) => NO_REFRESH.some((p) => path === p || path.startsWith(`${p}?`))

const networkError = () => new ApiError(0, 'NETWORK', 'Cannot reach the server. Check your connection and try again.')

/** The one /auth/refresh call in flight; every request that gets a 401 meanwhile waits for it. */
let refreshing: Promise<boolean> | null = null
/** Bumped after each successful refresh, so a 401 for a request sent with the old cookie just retries. */
let sessionGeneration = 0

/** Single-flight refresh: parallel 401s share one /auth/refresh call (the API rotates the token on every use). */
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch('/api/auth/refresh', {
    method: 'POST',
    credentials: 'include',
    headers: { accept: 'application/json', [CSRF_HEADER]: '1' },
  })
    .then((res) => {
      if (res.ok) sessionGeneration += 1
      return res.ok
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

let endingSession = false

/** The refresh token is gone or revoked: forget the user and the cached data, then go to the login page. */
async function endSession() {
  useSession.getState().clear()
  if (typeof window === 'undefined' || endingSession) return
  endingSession = true
  const { pathname, search } = window.location
  if (pathname === '/login') {
    peekQueryClient()?.clear()
    endingSession = false
    return
  }
  // Best effort: ask the API to clear the cookies so the proxy stops treating this browser as signed in
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include', headers: { [CSRF_HEADER]: '1' } }).catch(
    () => undefined,
  )
  peekQueryClient()?.clear()
  const target = new URLSearchParams({ next: `${pathname}${search}`, expired: '1' })
  window.location.replace(`/login?${target.toString()}`)
}

async function toApiError(res: Response): Promise<ApiError> {
  let body: Partial<ApiErrorBody> = {}
  try {
    body = (await res.json()) as Partial<ApiErrorBody>
  } catch {
    // not JSON (proxy error page, empty body)
  }
  const fallback =
    res.status === 429
      ? 'Too many attempts. Wait a minute and try again.'
      : res.status >= 500
        ? 'The server had a problem. Try again in a moment.'
        : 'Something went wrong.'
  const code = body.code ?? (res.status === 429 ? 'RATE_LIMITED' : `HTTP_${res.status}`)
  return new ApiError(res.status, code, body.message ?? fallback, body.fields)
}

/**
 * Calls the API through the admin's own origin (`/api/*` is rewritten to the NestJS API).
 * Sends cookies, adds the CSRF header to mutating requests, and on a 401 waits for the shared
 * refresh and retries once. If the session cannot be refreshed, the session store and the query
 * cache are cleared and the browser goes to /login?next=<current page>.
 */
export async function apiFetch<T>(path: string, init: ApiInit = {}): Promise<T> {
  const { json, headers: initHeaders, ...rest } = init
  const method = (rest.method ?? 'GET').toUpperCase()
  const headers = new Headers(initHeaders)
  headers.set('accept', 'application/json')
  if (json !== undefined) headers.set('content-type', 'application/json')
  if (!SAFE_METHODS.has(method)) headers.set(CSRF_HEADER, '1')

  const cleanPath = path.startsWith('/') ? path : `/${path}`
  const url = `/api${cleanPath}`
  const send = async () => {
    try {
      return await fetch(url, {
        ...rest,
        method,
        headers,
        credentials: 'include',
        body: json !== undefined ? JSON.stringify(json) : rest.body,
      })
    } catch {
      throw networkError()
    }
  }

  const sentWith = sessionGeneration
  let res = await send()

  if (res.status === 401 && !skipsRefresh(cleanPath)) {
    // Someone refreshed after this request left: the new cookies are already set, just retry
    const refreshed = sessionGeneration !== sentWith || (await refreshSession())
    if (refreshed) res = await send()
    if (res.status === 401) {
      const error = await toApiError(res)
      void endSession()
      throw error
    }
  }

  if (!res.ok) throw await toApiError(res)
  if (res.status === 204 || res.headers.get('content-length') === '0') return undefined as T
  return (await res.json()) as T
}
