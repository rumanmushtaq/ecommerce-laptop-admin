import type { Page, Route } from '@playwright/test'
import { can, CONTENT_DEFAULTS, CONTENT_KEYS, CONTENT_SCHEMAS, type ContentKey, type Role, type SessionUser, type SiteContentEntry } from '../src/shared'
import { mockApi, NAMES } from './discounts-helpers'

/**
 * In-memory stand-in for the phase 5 site content API (docs/money-content-contract.md, "Site content"):
 * GET /content in CONTENT_KEYS order, PUT validates with CONTENT_SCHEMAS (400 VALIDATION with dotted field
 * paths), DELETE puts the default back, 404 for unknown keys, 403 without content.edit.
 */

export interface ContentMockState {
  role: Role
  user: SessionUser
  entries: Record<ContentKey, SiteContentEntry>
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

/** Every block on its default, except `saved` (stored `hoursAgo`). */
export function createContentState(role: Role, saved: Partial<Record<ContentKey, { value: unknown; hoursAgo: number }>> = {}): ContentMockState {
  const entries = Object.fromEntries(
    CONTENT_KEYS.map((key) => {
      const s = saved[key]
      return [
        key,
        s
          ? { key, value: clone(s.value), updatedAt: new Date(Date.now() - s.hoursAgo * 3_600_000).toISOString() }
          : { key, value: clone(CONTENT_DEFAULTS[key]), updatedAt: null },
      ]
    }),
  ) as Record<ContentKey, SiteContentEntry>
  return {
    role,
    user: { id: `user-${role.toLowerCase()}`, name: NAMES[role], email: `${role.toLowerCase()}@noctis.test`, role } as SessionUser,
    entries,
  }
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const error = (route: Route, status: number, code: string, message: string, fields?: Record<string, string>) =>
  json(route, status, { statusCode: status, code, message, fields })

async function handleContent(state: ContentMockState, route: Route, method: string, path: string, _url: URL, body: Record<string, unknown>) {
  const parts = path.split('/').filter(Boolean)
  if (parts[0] !== 'content') return error(route, 404, 'NOT_FOUND', `No mock for ${method} ${path}`)
  if (!can(state.role, 'content.edit')) return error(route, 403, 'FORBIDDEN', 'Not allowed')
  if (parts.length === 1 && method === 'GET') return json(route, 200, { items: CONTENT_KEYS.map((k) => state.entries[k]) })
  const key = parts[1] as ContentKey
  if (!(CONTENT_KEYS as string[]).includes(key)) return error(route, 404, 'NOT_FOUND', 'Unknown content key')
  if (method === 'PUT') {
    const parsed = CONTENT_SCHEMAS[key].safeParse(body)
    if (!parsed.success) {
      const fields = Object.fromEntries(parsed.error.issues.map((i) => [i.path.map(String).join('.'), i.message]))
      return error(route, 400, 'VALIDATION', 'Check the highlighted fields', fields)
    }
    state.entries[key] = { key, value: parsed.data, updatedAt: new Date().toISOString() } as SiteContentEntry
    return json(route, 200, state.entries[key])
  }
  if (method === 'DELETE') {
    state.entries[key] = { key, value: clone(CONTENT_DEFAULTS[key]), updatedAt: null } as SiteContentEntry
    return json(route, 200, state.entries[key])
  }
  return error(route, 404, 'NOT_FOUND', `No mock for ${method} ${path}`)
}

export const mockContentApi = (page: Page, state: ContentMockState) => mockApi(page, state, handleContent)
