import { expect, request as playwrightRequest, type Page, type Request, type Route } from '@playwright/test'
import {
  can,
  RETURN_STATUSES,
  type CustomerDetail,
  type CustomerListItem,
  type OrderDetail,
  type OrderListItem,
  type OrderStatus,
  type ReturnDto,
  type ReturnStatus,
  type Role,
  type SessionUser,
} from '../src/shared'
import { db, tableExists } from './db'
import { ADMIN_URL, API_NOT_BUILT, API_URL, apiBuilt } from './env'
import { apiHasRoute } from './helpers'

/**
 * In-memory stand-in for the phase 4 returns and customers API (docs/orders-contract.md) behind page.route,
 * so the screens can be tested while the backend is still being built: Page<T> answers with `counts`,
 * BAD_STATUS on out-of-order steps, REFUND_TOO_HIGH above what was paid minus earlier refunds, 403 for
 * writes without orders.edit.
 */

const NAMES: Record<Role, string> = {
  OWNER: 'Ayesha Owner',
  MANAGER: 'Hamza Manager',
  ACCOUNTANT: 'Sana Accountant',
  STAFF: 'Bilal Staff',
}

const iso = (hoursAgo = 0) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString()

type OrderEvent = OrderDetail['events'][number]

export interface ReturnsMockState {
  role: Role
  user: SessionUser
  returns: ReturnDto[]
  customers: CustomerDetail[]
  /** Order events per order id (the return timeline reads them) */
  events: Record<string, OrderEvent[]>
  /** Units put back per SKU by "receive" */
  restocked: Record<string, number>
  seq: number
}

interface ItemSeed {
  product: string
  variant: string
  sku: string
  qty: number
  price: number
}

interface ReturnSeed {
  number: string
  customerId: string
  status: ReturnStatus
  reason: string
  items: ItemSeed[]
  hoursAgo: number
  orderTotal?: number
}

const AURA = { product: 'Aura 14', variant: 'Obsidian · 16GB · 512GB', sku: 'NX-AURA14-16-512', price: 289_999_00 }
const VEGA = { product: 'Vega 27 Display', variant: 'Matte · 4K', sku: 'NX-VEGA27-MATTE', price: 89_500_00 }
const HALO = { product: 'Halo 13 Air', variant: 'Silver · 16GB · 512GB', sku: 'NX-HALO13-16-512', price: 174_000_00 }
const TITAN = { product: 'Titan Tower', variant: 'RTX 4080 · 64GB', sku: 'NX-TITAN-RTX-4080', price: 649_000_00 }
const NOVA = { product: 'Nova 15', variant: 'Slate · 32GB · 1TB', sku: 'NX-NOVA15-32-1T', price: 198_500_00 }

interface CustomerSeed {
  id: string
  name: string
  phone: string
  email: string | null
  hasAccount: boolean
  emailVerified?: boolean
  joinedDaysAgo: number
  city: string
  province: string
  address: string
}

export const CUSTOMER_SEEDS: CustomerSeed[] = [
  { id: 'cus-sara', name: 'Sara Ahmed', phone: '+923001234567', email: 'sara.ahmed@example.pk', hasAccount: true, emailVerified: true, joinedDaysAgo: 210, city: 'Lahore', province: 'Punjab', address: 'House 12, Street 4, DHA Phase 5' },
  { id: 'cus-bilal', name: 'Bilal Khan', phone: '+923214567890', email: null, hasAccount: false, joinedDaysAgo: 40, city: 'Karachi', province: 'Sindh', address: 'Flat 7B, Clifton Block 2, near Teen Talwar' },
  { id: 'cus-ayesha', name: 'Ayesha Malik', phone: '+923335550101', email: 'ayesha.malik@example.pk', hasAccount: true, emailVerified: false, joinedDaysAgo: 120, city: 'Islamabad', province: 'Islamabad Capital Territory', address: 'House 88, Street 21, F-10/2' },
  { id: 'cus-hamza', name: 'Hamza Tariq', phone: '+923451112233', email: 'hamza.t@example.pk', hasAccount: false, joinedDaysAgo: 75, city: 'Faisalabad', province: 'Punjab', address: 'Plot 3, Madina Town, Susan Road' },
  { id: 'cus-zainab', name: 'Zainab Qureshi', phone: '+923007778899', email: 'zainab.q@example.pk', hasAccount: true, emailVerified: true, joinedDaysAgo: 15, city: 'Multan', province: 'Punjab', address: 'House 5, Gulgasht Colony, Bosan Road' },
  { id: 'cus-omar', name: 'Omar Farooq', phone: '+923122223344', email: null, hasAccount: false, joinedDaysAgo: 5, city: 'Peshawar', province: 'Khyber Pakhtunkhwa', address: 'Shop 14, University Road, near Board Bazaar' },
]

export const RETURN_SEEDS: ReturnSeed[] = [
  {
    number: 'NX-10042',
    customerId: 'cus-sara',
    status: 'REQUESTED',
    reason: 'The laptop screen has three dead pixels near the top left corner, and the display arrived with a cracked stand.',
    items: [
      { ...AURA, qty: 1 },
      { ...VEGA, qty: 1 },
    ],
    hoursAgo: 3,
  },
  { number: 'NX-10057', customerId: 'cus-bilal', status: 'REQUESTED', reason: 'Ordered the wrong colour, box is still sealed.', items: [{ ...HALO, qty: 1 }], hoursAgo: 8 },
  { number: 'NX-10031', customerId: 'cus-ayesha', status: 'APPROVED', reason: 'Fan is very loud under light load, keeps whining.', items: [{ ...NOVA, qty: 2 }], hoursAgo: 30 },
  { number: 'NX-10019', customerId: 'cus-hamza', status: 'RECEIVED', reason: 'Keyboard backlight does not turn on.', items: [{ ...AURA, qty: 1 }], hoursAgo: 72 },
  { number: 'NX-10008', customerId: 'cus-sara', status: 'REFUNDED', reason: 'Changed my mind within the return window.', items: [{ ...VEGA, qty: 1 }], hoursAgo: 240 },
  { number: 'NX-10011', customerId: 'cus-zainab', status: 'REJECTED', reason: 'Battery drains fast (used for 5 weeks).', items: [{ ...TITAN, qty: 1 }], hoursAgo: 200 },
  { number: 'NX-10063', customerId: 'cus-omar', status: 'APPROVED', reason: 'Charger missing from the box.', items: [{ ...HALO, qty: 1 }], hoursAgo: 50 },
]

const order = (n: string): { id: string; number: string } => ({ id: `ord-${n.slice(3)}`, number: n })

function makeReturn(state: ReturnsMockState, seed: ReturnSeed, index: number): ReturnDto {
  const customer = state.customers.find((c) => c.id === seed.customerId) ?? CUSTOMER_SEEDS[0]!
  const items = seed.items.map((it, i) => ({
    id: `ri-${index + 1}-${i + 1}`,
    orderItemId: `oi-${index + 1}-${i + 1}`,
    productName: it.product,
    variantName: it.variant,
    sku: it.sku,
    quantity: it.qty,
    unitPrice: it.price,
    restock: true,
  }))
  const suggested = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0)
  const terminal = seed.status === 'REFUNDED' || seed.status === 'REJECTED'
  const o = order(seed.number)
  const ret: ReturnDto = {
    id: `ret-${index + 1}`,
    status: seed.status,
    reason: seed.reason,
    refundAmount: seed.status === 'REFUNDED' ? suggested : 0,
    createdAt: iso(seed.hoursAgo),
    resolvedAt: terminal ? iso(seed.hoursAgo - 20) : null,
    order: { ...o, total: seed.orderTotal ?? suggested + 500_00, status: seed.status === 'REFUNDED' ? 'RETURNED' : 'DELIVERED' },
    customer: { id: customer.id, name: customer.name, phone: customer.phone },
    items,
    suggestedRefund: suggested,
  }
  // Timeline events for the steps already taken
  const events: OrderEvent[] = [{ id: `ev-${o.id}-req`, status: 'DELIVERED', note: 'Return requested', visibleToCustomer: true, by: null, at: ret.createdAt }]
  const steps: [ReturnStatus, string][] = [
    ['APPROVED', 'Return approved'],
    ['RECEIVED', 'Return received'],
    ['REFUNDED', 'Return refunded'],
  ]
  const reached = ['REQUESTED', 'APPROVED', 'RECEIVED', 'REFUNDED'].indexOf(seed.status)
  steps.forEach(([, note], i) => {
    if (i + 1 <= reached) {
      events.push({ id: `ev-${o.id}-${i}`, status: 'DELIVERED', note, visibleToCustomer: true, by: { id: 'u1', name: 'Hamza Manager' }, at: iso(seed.hoursAgo - (i + 1) * 5) })
    }
  })
  if (seed.status === 'REJECTED') {
    events.push({ id: `ev-${o.id}-rej`, status: 'DELIVERED', note: 'Return rejected: battery wear is not a defect', visibleToCustomer: true, by: { id: 'u1', name: 'Hamza Manager' }, at: ret.resolvedAt! })
  }
  state.events[o.id] = events
  return ret
}

function makeCustomer(seed: CustomerSeed, index: number): CustomerDetail {
  const orders: OrderListItem[] = []
  const count = [5, 1, 3, 2, 4, 0][index] ?? 1
  const statuses: OrderStatus[] = ['DELIVERED', 'DELIVERED', 'SHIPPED', 'CANCELLED', 'PENDING']
  for (let i = 0; i < count; i++) {
    orders.push({
      id: `ord-${seed.id}-${i + 1}`,
      number: `NX-${10100 + index * 10 + i}`,
      status: statuses[i % statuses.length]!,
      paymentStatus: 'PAID',
      customer: { id: seed.id, name: seed.name, phone: seed.phone },
      city: seed.city,
      itemCount: (i % 3) + 1,
      total: [289_999_00, 174_000_00, 89_500_00, 649_000_00, 198_500_00][(index + i) % 5]! + 500_00,
      hasOpenReturn: index === 0 && i === 0,
      createdAt: iso(24 * (i * 9 + index + 1)),
    })
  }
  const counted = orders.filter((o) => o.status !== 'CANCELLED')
  const totalSpent = counted.reduce((s, o) => s + o.total, 0)
  const addresses = [
    { address: seed.address, city: seed.city, province: seed.province, postalCode: index % 2 ? null : '54000', lastUsedAt: orders[0]?.createdAt ?? iso(24) },
  ]
  if (index === 0) addresses.push({ address: 'Office 301, Arfa Software Technology Park, Ferozepur Road', city: 'Lahore', province: 'Punjab', postalCode: '54600', lastUsedAt: iso(24 * 30) })
  return {
    id: seed.id,
    name: seed.name,
    phone: seed.phone,
    email: seed.email,
    hasAccount: seed.hasAccount,
    emailVerified: Boolean(seed.emailVerified),
    orderCount: orders.length,
    totalSpent,
    averageOrder: counted.length ? Math.round(totalSpent / counted.length) : 0,
    lastOrderAt: orders[0]?.createdAt ?? null,
    createdAt: iso(24 * seed.joinedDaysAgo),
    addresses,
    orders,
  }
}

export function createReturnsState(role: Role): ReturnsMockState {
  const state: ReturnsMockState = {
    role,
    user: { id: `user-${role.toLowerCase()}`, name: NAMES[role], email: `${role.toLowerCase()}@noctis.test`, role } as SessionUser,
    returns: [],
    customers: CUSTOMER_SEEDS.map(makeCustomer),
    events: {},
    restocked: {},
    seq: 100,
  }
  state.returns = RETURN_SEEDS.map((s, i) => makeReturn(state, s, i))
  return state
}

export const returnByNumber = (state: ReturnsMockState, number: string) => state.returns.find((r) => r.order.number === number)!

// ---------- Route handler ----------

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

const error = (route: Route, status: number, code: string, message: string, fields?: Record<string, string>) =>
  json(route, status, { statusCode: status, code, message, fields })

function paginate<T>(items: T[], url: URL) {
  const page = Number(url.searchParams.get('page') ?? 1)
  const pageSize = Number(url.searchParams.get('pageSize') ?? 50)
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize }
}

const digits = (s: string) => s.replace(/\D/g, '')
function matches(q: string, ...fields: (string | null | undefined)[]) {
  const needle = q.toLowerCase()
  const d = digits(q)
  return fields.some((f) => f && (f.toLowerCase().includes(needle) || (d.length >= 4 && digits(f).includes(d))))
}

export interface ReturnsMockApi {
  state: ReturnsMockState
  calls: { method: string; path: string; body: unknown }[]
  override(fn: (req: Request, route: Route, url: URL) => Promise<boolean> | boolean): void
}

/** Signs the browser in as the state's role (cookie for the proxy + mocked /auth/me) and serves /api from `state`. */
export async function mockReturnsApi(page: Page, state: ReturnsMockState): Promise<ReturnsMockApi> {
  await page.context().addCookies([{ name: 'nx_rt', value: 'mock-refresh', url: ADMIN_URL }])
  const calls: ReturnsMockApi['calls'] = []
  const overrides: Parameters<ReturnsMockApi['override']>[0][] = []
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
    await handle(state, route, req.method(), path, url, (body ?? {}) as Record<string, unknown>)
  })
  return { state, calls, override: (fn) => void overrides.push(fn) }
}

function addEvent(state: ReturnsMockState, ret: ReturnDto, note: string) {
  const list = (state.events[ret.order.id] ??= [])
  list.push({ id: `ev-${++state.seq}`, status: ret.order.status, note, visibleToCustomer: true, by: { id: state.user.id, name: state.user.name }, at: new Date().toISOString() })
}

function orderDetail(state: ReturnsMockState, orderId: string): OrderDetail | null {
  const ret = state.returns.find((r) => r.order.id === orderId)
  if (!ret) return null
  return {
    id: orderId,
    number: ret.order.number,
    status: ret.order.status,
    paymentStatus: ret.status === 'REFUNDED' ? 'REFUNDED' : 'PAID',
    allowedNext: [],
    customer: { ...ret.customer, email: null, orderCount: 1, hasAccount: false },
    shipping: { name: ret.customer.name, phone: ret.customer.phone, email: null, address: 'House 1', city: 'Lahore', province: 'Punjab', postalCode: null },
    customerNote: null,
    courier: 'TCS',
    trackingNumber: '7781234',
    items: [],
    subtotal: ret.order.total - 500_00,
    discount: 0,
    discountCode: null,
    shippingFee: 500_00,
    total: ret.order.total,
    events: state.events[orderId] ?? [],
    returns: [],
    createdAt: ret.createdAt,
    updatedAt: ret.createdAt,
  }
}

async function handle(state: ReturnsMockState, route: Route, method: string, path: string, url: URL, body: Record<string, unknown>) {
  const parts = path.split('/').filter(Boolean)
  if (path === '/auth/me') return json(route, 200, state.user)
  if (path.startsWith('/auth/')) return route.fulfill({ status: 204, body: '' })

  if (parts[0] === 'returns') {
    if (!can(state.role, 'orders.view')) return error(route, 403, 'FORBIDDEN', 'Not allowed')
    if (parts.length === 1 && method === 'GET') {
      const q = url.searchParams.get('q')?.trim() ?? ''
      const status = url.searchParams.get('status')
      const searched = state.returns
        .filter((r) => !q || matches(q, r.order.number, r.customer.name, r.customer.phone))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      const counts = Object.fromEntries(RETURN_STATUSES.map((s) => [s, searched.filter((r) => r.status === s).length]))
      return json(route, 200, { ...paginate(status ? searched.filter((r) => r.status === status) : searched, url), counts })
    }
    const ret = state.returns.find((r) => r.id === parts[1])
    if (!ret) return error(route, 404, 'NOT_FOUND', 'Return not found')
    if (parts.length === 2 && method === 'GET') return json(route, 200, ret)
    if (parts.length === 3 && method === 'POST') {
      if (!can(state.role, 'orders.edit')) return error(route, 403, 'FORBIDDEN', 'Not allowed')
      const action = parts[2]
      const bad = () => error(route, 409, 'BAD_STATUS', `This return is already ${ret.status.toLowerCase()}`)
      const note = typeof body.note === 'string' ? `: ${body.note}` : ''
      if (action === 'approve') {
        if (ret.status !== 'REQUESTED') return bad()
        ret.status = 'APPROVED'
        addEvent(state, ret, `Return approved${note}`)
      } else if (action === 'reject') {
        if (ret.status !== 'REQUESTED' && ret.status !== 'APPROVED') return bad()
        ret.status = 'REJECTED'
        ret.resolvedAt = new Date().toISOString()
        addEvent(state, ret, `Return rejected${note}`)
      } else if (action === 'receive') {
        if (ret.status !== 'APPROVED') return bad()
        const marks = (body.items ?? []) as { returnItemId: string; restock: boolean }[]
        for (const item of ret.items) {
          const mark = marks.find((m) => m.returnItemId === item.id)
          item.restock = mark ? mark.restock : true
          if (item.restock) state.restocked[item.sku] = (state.restocked[item.sku] ?? 0) + item.quantity
        }
        ret.status = 'RECEIVED'
        addEvent(state, ret, `Return received${note}`)
      } else if (action === 'refund') {
        if (ret.status !== 'RECEIVED') return bad()
        const amount = Number(body.amount)
        const earlier = state.returns.filter((r) => r.order.id === ret.order.id && r.status === 'REFUNDED').reduce((s, r) => s + r.refundAmount, 0)
        const max = ret.order.total - earlier
        if (amount > max) return error(route, 400, 'REFUND_TOO_HIGH', `The most you can refund on this order is Rs ${(max / 100).toLocaleString('en-US')}`)
        ret.status = 'REFUNDED'
        ret.refundAmount = amount
        ret.resolvedAt = new Date().toISOString()
        ret.order.status = 'RETURNED'
        addEvent(state, ret, `Return refunded${note}`)
      } else return error(route, 404, 'NOT_FOUND', 'Unknown action')
      return json(route, 200, ret)
    }
  }

  if (parts[0] === 'orders' && parts.length === 2 && method === 'GET') {
    const detail = orderDetail(state, parts[1]!)
    return detail ? json(route, 200, detail) : error(route, 404, 'NOT_FOUND', 'Order not found')
  }

  if (parts[0] === 'customers') {
    if (!can(state.role, 'customers.view')) return error(route, 403, 'FORBIDDEN', 'Not allowed')
    if (parts.length === 1 && method === 'GET') {
      const q = url.searchParams.get('q')?.trim() ?? ''
      const hasAccount = url.searchParams.get('hasAccount')
      const [field, dir] = (url.searchParams.get('sort') ?? 'createdAt:desc').split(':') as [keyof CustomerListItem, string]
      const list: CustomerListItem[] = state.customers
        .filter((c) => !q || matches(q, c.name, c.phone, c.email))
        .filter((c) => !hasAccount || String(c.hasAccount) === hasAccount)
        .map(({ addresses: _a, orders: _o, emailVerified: _e, averageOrder: _v, ...row }) => row)
        .sort((a, b) => {
          const x = a[field] ?? ''
          const y = b[field] ?? ''
          const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
          return dir === 'desc' ? -cmp : cmp
        })
      return json(route, 200, paginate(list, url))
    }
    const c = state.customers.find((x) => x.id === parts[1])
    if (!c) return error(route, 404, 'NOT_FOUND', 'Customer not found')
    return json(route, 200, c)
  }

  return error(route, 404, 'NOT_FOUND', `No mock for ${method} ${path}`)
}

// ---------- Real API ----------

/** True when the API answers this GET route with anything but 404 (401 without a session is fine). */
export async function apiHasGetRoute(path: string): Promise<boolean> {
  const api = await playwrightRequest.newContext()
  try {
    const res = await api.get(`${API_URL}${path}`)
    return res.status() !== 404
  } catch {
    return false
  } finally {
    await api.dispose()
  }
}

/** Why a phase 4 real-API spec can't run yet, or null when the backend and tables are ready. */
export async function phase4Blocker(postRoutes: string[], getRoutes: string[], tables: string[]): Promise<string | null> {
  if (!apiBuilt) return API_NOT_BUILT
  for (const r of postRoutes) if (!(await apiHasRoute(r))) return `API has no POST ${r} yet (noctis-api/dist not rebuilt with phase 4)`
  for (const r of getRoutes) if (!(await apiHasGetRoute(r))) return `API has no GET ${r} yet (noctis-api/dist not rebuilt with phase 4)`
  for (const t of tables) if (!(await tableExists(t))) return `table "${t}" does not exist in noctis_test yet`
  return null
}

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(0)
}

export const PHONE = { width: 390, height: 844 }

// ---------- Real API: a delivered order and its return ----------

const CSRF_HEADERS = { 'x-noctis-csrf': '1' }

export interface RealOrder {
  id: string
  number: string
  /** Shopper phone as typed at checkout (local format) */
  phone: string
  customerId: string
  total: number
  items: { id: string; variantId: string; sku: string; quantity: number; unitPrice: number }[]
}

/** A random Pakistani mobile number (local format), so each run gets its own guest customer. */
export const randomPhone = () => `0300${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`

/**
 * Places an order through the public checkout (quote first, so expectedTotal matches) on the admin origin.
 * The page must not be signed in as anyone in particular: checkout is public.
 */
export async function placeOrder(
  page: Page,
  lines: { variantId: string; quantity: number }[],
  shopper: { name: string; phone: string; email?: string },
): Promise<RealOrder> {
  const quote = await page.request.post('/api/checkout/quote', { headers: CSRF_HEADERS, data: { lines } })
  expect(quote.status(), `quote: ${await quote.text()}`).toBe(200)
  const { total } = (await quote.json()) as { total: number }
  const res = await page.request.post('/api/checkout', {
    headers: CSRF_HEADERS,
    data: {
      name: shopper.name,
      phone: shopper.phone,
      email: shopper.email ?? '',
      address: 'House 12, Street 4, DHA Phase 5',
      city: 'Lahore',
      province: 'Punjab',
      lines,
      expectedTotal: total,
    },
  })
  expect(res.status(), `checkout: ${await res.text()}`).toBe(201)
  const { number } = (await res.json()) as { number: string }
  const row = await db().order.findUniqueOrThrow({ where: { number }, include: { items: true } })
  return {
    id: row.id,
    number,
    phone: shopper.phone,
    customerId: row.customerId,
    total: row.total,
    items: row.items.map((i: { id: string; variantId: string; sku: string; quantity: number; unitPrice: number }) => ({
      id: i.id,
      variantId: i.variantId,
      sku: i.sku,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
  }
}

/** Moves an order PENDING → … → DELIVERED as the signed-in admin (owner). */
export async function deliverOrder(page: Page, orderId: string) {
  for (const step of [
    { status: 'CONFIRMED' },
    { status: 'PACKED' },
    { status: 'SHIPPED', courier: 'TCS', trackingNumber: `E2E${Date.now()}` },
    { status: 'DELIVERED' },
  ]) {
    const res = await page.request.post(`/api/orders/${orderId}/status`, { headers: CSRF_HEADERS, data: step })
    expect(res.status(), `order → ${step.status}: ${await res.text()}`).toBe(200)
  }
  // Cash on delivery: the rider's cash is recorded, so the order can be refunded later
  const paid = await page.request.post(`/api/orders/${orderId}/payment`, { headers: CSRF_HEADERS, data: { status: 'PAID' } })
  expect(paid.status(), `payment received: ${await paid.text()}`).toBe(200)
}

/** The shopper asks for a return (public route). */
export async function requestReturn(page: Page, order: RealOrder, items: { orderItemId: string; quantity: number }[], reason: string) {
  const res = await page.request.post('/api/returns', {
    headers: CSRF_HEADERS,
    data: { number: order.number, phone: order.phone, reason, items },
  })
  expect(res.status(), `return request: ${await res.text()}`).toBe(201)
  return ((await res.json()) as { id: string; status: string }).id
}

export async function returnStep(page: Page, returnId: string, action: 'approve' | 'reject' | 'receive' | 'refund', data: unknown = {}) {
  return page.request.post(`/api/returns/${returnId}/${action}`, { headers: CSRF_HEADERS, data })
}

/** Removes the orders (with their events, items and returns) and the customers a spec created. */
export async function deleteOrdersOf(customerIds: string[]) {
  if (!customerIds.length) return
  const prisma = db()
  const orders: { id: string }[] = await prisma.order.findMany({ where: { customerId: { in: customerIds } }, select: { id: true } })
  const orderIds = orders.map((o) => o.id)
  await prisma.returnItem.deleteMany({ where: { return: { orderId: { in: orderIds } } } })
  await prisma.returnRequest.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.orderEvent.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } })
  await prisma.customer.deleteMany({ where: { id: { in: customerIds } } })
}
