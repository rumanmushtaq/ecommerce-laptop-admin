import type { Page, Request, Route } from '@playwright/test'
import { can, discountCodeSchema, DISCOUNT_STATES, type DiscountCodeDto, type DiscountState, type Role, type SessionUser } from '../src/shared'
import { ADMIN_URL } from './env'

/**
 * In-memory stand-in for the phase 5 discount API (docs/money-content-contract.md, "Discount codes") behind
 * page.route: Page<T> + counts per state, CODE_TAKEN, CODE_LOCKED when a used code changes code or type,
 * IN_USE when orders used the code, 403 without discounts.edit.
 */

export const NAMES: Record<Role, string> = {
  OWNER: 'Ayesha Owner',
  MANAGER: 'Hamza Manager',
  ACCOUNTANT: 'Sana Accountant',
  STAFF: 'Bilal Staff',
}

const DAY = 86_400_000
const iso = (daysFromNow: number) => new Date(Date.now() + daysFromNow * DAY).toISOString()

export function stateOf(d: Pick<DiscountCodeDto, 'active' | 'maxUses' | 'usedCount' | 'endsAt' | 'startsAt'>, now = Date.now()): DiscountState {
  if (!d.active) return 'inactive'
  if (d.maxUses !== null && d.usedCount >= d.maxUses) return 'used_up'
  if (d.endsAt && Date.parse(d.endsAt) <= now) return 'expired'
  if (d.startsAt && Date.parse(d.startsAt) > now) return 'scheduled'
  return 'active'
}

type Seed = Omit<DiscountCodeDto, 'id' | 'state' | 'createdAt'> & { createdDaysAgo: number }

const SEEDS: Seed[] = [
  { code: 'NIGHTSALE', type: 'PERCENT', value: 12, minSubtotal: 0, maxUses: 100, usedCount: 37, startsAt: iso(-10), endsAt: iso(20), active: true, totalDiscounted: 1_284_000_00, orderCount: 37, createdDaysAgo: 10 },
  { code: 'WELCOME500', type: 'FIXED', value: 500_00, minSubtotal: 20_000_00, maxUses: null, usedCount: 0, startsAt: null, endsAt: null, active: true, totalDiscounted: 0, orderCount: 0, createdDaysAgo: 8 },
  { code: 'VIP15', type: 'PERCENT', value: 15, minSubtotal: 100_000_00, maxUses: null, usedCount: 0, startsAt: null, endsAt: null, active: true, totalDiscounted: 0, orderCount: 0, createdDaysAgo: 6 },
  { code: 'EID2027', type: 'PERCENT', value: 10, minSubtotal: 0, maxUses: 500, usedCount: 0, startsAt: iso(60), endsAt: iso(70), active: true, totalDiscounted: 0, orderCount: 0, createdDaysAgo: 5 },
  { code: 'BLACKFRIDAY', type: 'PERCENT', value: 20, minSubtotal: 0, maxUses: null, usedCount: 120, startsAt: iso(-40), endsAt: iso(-7), active: true, totalDiscounted: 6_480_000_00, orderCount: 118, createdDaysAgo: 45 },
  { code: 'LAUNCH50', type: 'FIXED', value: 2_000_00, minSubtotal: 0, maxUses: 50, usedCount: 50, startsAt: null, endsAt: null, active: true, totalDiscounted: 100_000_00, orderCount: 50, createdDaysAgo: 90 },
  { code: 'STAFFONLY', type: 'PERCENT', value: 30, minSubtotal: 0, maxUses: null, usedCount: 3, startsAt: null, endsAt: null, active: false, totalDiscounted: 210_000_00, orderCount: 3, createdDaysAgo: 120 },
]

export interface DiscountsMockState {
  role: Role
  user: SessionUser
  discounts: DiscountCodeDto[]
  seq: number
}

export function createDiscountsState(role: Role): DiscountsMockState {
  return {
    role,
    user: { id: `user-${role.toLowerCase()}`, name: NAMES[role], email: `${role.toLowerCase()}@noctis.test`, role } as SessionUser,
    discounts: SEEDS.map(({ createdDaysAgo, ...s }, i) => {
      const d = { ...s, id: `dc-${i + 1}`, createdAt: iso(-createdDaysAgo), state: 'active' as DiscountState }
      return { ...d, state: stateOf(d) }
    }),
    seq: 100,
  }
}

export const discountByCode = (state: DiscountsMockState, code: string) => state.discounts.find((d) => d.code === code)!

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const error = (route: Route, status: number, code: string, message: string, fields?: Record<string, string>) =>
  json(route, status, { statusCode: status, code, message, fields })

export interface MockCall {
  method: string
  path: string
  body: unknown
}

export interface MockApi<S> {
  state: S
  calls: MockCall[]
  /** Runs before the in-memory handler; return true when it answered the request. */
  override(fn: (req: Request, route: Route, url: URL) => Promise<boolean> | boolean): void
}

/** Signs the browser in (proxy cookie + mocked /auth/me) and serves /api/** through `handle`. */
export async function mockApi<S extends { user: SessionUser }>(
  page: Page,
  state: S,
  handle: (state: S, route: Route, method: string, path: string, url: URL, body: Record<string, unknown>) => Promise<void>,
): Promise<MockApi<S>> {
  await page.context().addCookies([{ name: 'nx_rt', value: 'mock-refresh', url: ADMIN_URL }])
  const calls: MockCall[] = []
  const overrides: Parameters<MockApi<S>['override']>[0][] = []
  await page.route('**/api/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.replace(/^\/api/, '')
    let body: unknown
    try {
      body = req.postDataJSON()
    } catch {
      body = req.postData()
    }
    calls.push({ method: req.method(), path: `${path}${url.search}`, body })
    for (const fn of overrides) if (await fn(req, route, url)) return
    if (path === '/auth/me') return json(route, 200, state.user)
    if (path.startsWith('/auth/')) return route.fulfill({ status: 204, body: '' })
    await handle(state, route, req.method(), path, url, (body ?? {}) as Record<string, unknown>)
  })
  return { state, calls, override: (fn) => void overrides.push(fn) }
}

function validation(route: Route, issues: { path: PropertyKey[]; message: string }[]) {
  const fields = Object.fromEntries(issues.map((i) => [i.path.map(String).join('.'), i.message]))
  return error(route, 400, 'VALIDATION', 'Check the highlighted fields', fields)
}

async function handleDiscounts(state: DiscountsMockState, route: Route, method: string, path: string, url: URL, body: Record<string, unknown>) {
  const parts = path.split('/').filter(Boolean)
  if (parts[0] !== 'discounts') return error(route, 404, 'NOT_FOUND', `No mock for ${method} ${path}`)
  if (!can(state.role, 'discounts.edit')) return error(route, 403, 'FORBIDDEN', 'Not allowed')

  if (parts.length === 1 && method === 'GET') {
    const q = url.searchParams.get('q')?.trim().toUpperCase() ?? ''
    const filter = url.searchParams.get('state')
    const searched = state.discounts.filter((d) => !q || d.code.includes(q)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const counts = Object.fromEntries(DISCOUNT_STATES.map((s) => [s, searched.filter((d) => d.state === s).length]))
    const rows = filter ? searched.filter((d) => d.state === filter) : searched
    const pageNo = Number(url.searchParams.get('page') ?? 1)
    const pageSize = Number(url.searchParams.get('pageSize') ?? 50)
    return json(route, 200, { items: rows.slice((pageNo - 1) * pageSize, pageNo * pageSize), total: rows.length, page: pageNo, pageSize, counts })
  }

  if (parts.length === 1 && method === 'POST') {
    const parsed = discountCodeSchema.safeParse(body)
    if (!parsed.success) return validation(route, parsed.error.issues)
    if (state.discounts.some((d) => d.code === parsed.data.code))
      return error(route, 409, 'CODE_TAKEN', 'That code is already taken', { code: 'That code is already taken' })
    const d: DiscountCodeDto = { ...parsed.data, id: `dc-${++state.seq}`, usedCount: 0, totalDiscounted: 0, orderCount: 0, createdAt: new Date().toISOString(), state: 'active' }
    d.state = stateOf(d)
    state.discounts.push(d)
    return json(route, 201, d)
  }

  const found = state.discounts.find((d) => d.id === parts[1])
  if (!found) return error(route, 404, 'NOT_FOUND', 'Discount code not found')
  if (parts.length === 2 && method === 'GET') return json(route, 200, found)

  if (parts.length === 2 && method === 'PATCH') {
    const parsed = discountCodeSchema.safeParse(body)
    if (!parsed.success) return validation(route, parsed.error.issues)
    const v = parsed.data
    if (found.usedCount > 0 && (v.code !== found.code || v.type !== found.type))
      return error(route, 409, 'CODE_LOCKED', 'This code was used, so its code and type can’t change', { code: 'This code was used, so its code and type can’t change' })
    if (state.discounts.some((d) => d.id !== found.id && d.code === v.code))
      return error(route, 409, 'CODE_TAKEN', 'That code is already taken', { code: 'That code is already taken' })
    Object.assign(found, v)
    found.state = stateOf(found)
    return json(route, 200, found)
  }

  if (parts.length === 2 && method === 'DELETE') {
    if (found.orderCount > 0) return error(route, 409, 'IN_USE', 'Orders used this code — deactivate it instead')
    state.discounts = state.discounts.filter((d) => d.id !== found.id)
    return route.fulfill({ status: 204, body: '' })
  }
  return error(route, 404, 'NOT_FOUND', `No mock for ${method} ${path}`)
}

export const mockDiscountsApi = (page: Page, state: DiscountsMockState) => mockApi(page, state, handleDiscounts)
