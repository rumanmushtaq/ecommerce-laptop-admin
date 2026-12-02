import { expect, type BrowserContext, type Page, type Request, type Route } from '@playwright/test'
import {
  can,
  canMoveOrder,
  ORDER_STATUSES,
  ORDER_TRANSITIONS,
  type OrderDetail,
  type OrderListItem,
  type OrderStatus,
  type PaymentStatus,
  type Role,
  type SessionUser,
} from '../src/shared'
import { db, tableExists } from './db'
import { ADMIN_URL, API_NOT_BUILT, apiBuilt } from './env'
import { apiHasRoute, CSRF } from './helpers'

/**
 * In-memory stand-in for the phase 4 admin orders API (docs/orders-contract.md, "Admin orders") behind
 * context.route, so the orders UI can be tested while the backend is being built, and two tabs share one state.
 * Paisa money, Page<T> + counts, unitCost/profit only for costs.view, writes only for orders.edit,
 * BAD_TRANSITION / BAD_PAYMENT conflicts, CANCELLED puts stock back.
 */

const NAMES: Record<Role, string> = {
  OWNER: 'Ayesha Owner',
  MANAGER: 'Hamza Manager',
  ACCOUNTANT: 'Sana Accountant',
  STAFF: 'Bilal Staff',
}

export interface MockOrders {
  role: Role
  user: SessionUser
  /** Full orders, unitCost and profit included (stripped per role when answered) */
  orders: OrderDetail[]
  /** Stock per variant id (cancel puts units back) */
  stock: Record<string, number>
  seq: number
}

export const iso = (minutesAgo = 0) => new Date(Date.now() - minutesAgo * 60_000).toISOString()

export function createOrdersState(role: Role): MockOrders {
  return {
    role,
    user: { id: `user-${role.toLowerCase()}`, name: NAMES[role], email: `${role.toLowerCase()}@noctis.test`, role },
    orders: [],
    stock: {},
    seq: 1,
  }
}

export interface ItemSeed {
  variantId?: string
  productName?: string
  variantName?: string
  sku?: string
  unitPrice?: number
  unitCost?: number
  quantity?: number
  returnedQuantity?: number
  image?: string | null
}

export interface OrderSeed {
  status?: OrderStatus
  paymentStatus?: PaymentStatus
  customer?: { name?: string; phone?: string; email?: string | null; orderCount?: number; hasAccount?: boolean }
  city?: string
  province?: string
  address?: string
  items?: ItemSeed[]
  discount?: number
  discountCode?: string | null
  shippingFee?: number
  minutesAgo?: number
  courier?: string | null
  trackingNumber?: string | null
  customerNote?: string | null
  returns?: OrderDetail['returns']
  /** What the API offers next (default: ORDER_TRANSITIONS of the status) */
  allowedNext?: OrderStatus[]
}

const DEFAULT_ITEMS: ItemSeed[] = [
  { productName: 'Aura 14', variantName: 'Obsidian · 16GB · 512GB', sku: 'NX-AURA14-16-512', unitPrice: 289_999_00, unitCost: 182_500_00, quantity: 1 },
]

function recompute(o: OrderDetail) {
  o.subtotal = o.items.reduce((s, i) => s + i.lineTotal, 0)
  o.total = o.subtotal - o.discount + o.shippingFee
  o.profit = o.items.reduce((s, i) => s + (i.unitPrice - (i.unitCost ?? 0)) * i.quantity, 0) - o.discount
}

export function addOrder(state: MockOrders, seed: OrderSeed = {}): OrderDetail {
  const n = state.seq++
  const status = seed.status ?? 'PENDING'
  const id = `ord-${n}`
  const customer = {
    id: `cus-${n}`,
    name: seed.customer?.name ?? `Customer ${n}`,
    phone: seed.customer?.phone ?? `+92300${String(1_000_000 + n).slice(-7)}`,
    email: seed.customer?.email === undefined ? `customer${n}@example.pk` : seed.customer.email,
    orderCount: seed.customer?.orderCount ?? 1,
    hasAccount: seed.customer?.hasAccount ?? false,
  }
  const createdAt = iso(seed.minutesAgo ?? n * 37)
  const items = (seed.items ?? DEFAULT_ITEMS).map((it, k) => {
    const quantity = it.quantity ?? 1
    const unitPrice = it.unitPrice ?? 150_000_00
    const variantId = it.variantId ?? `var-${(it.sku ?? `sku-${k}`).toLowerCase()}`
    state.stock[variantId] ??= 10
    return {
      id: `${id}-item-${k + 1}`,
      variantId,
      productName: it.productName ?? 'Halo 13 Air',
      variantName: it.variantName ?? 'Silver · 16GB · 512GB',
      sku: it.sku ?? `NX-SKU-${k + 1}`,
      image: it.image ?? null,
      unitPrice,
      quantity,
      lineTotal: unitPrice * quantity,
      returnedQuantity: it.returnedQuantity ?? 0,
      unitCost: it.unitCost ?? 100_000_00,
    }
  })
  const events: OrderDetail['events'] = [{ id: `${id}-ev-1`, status: 'PENDING', note: 'Order placed', visibleToCustomer: true, by: null, at: createdAt }]
  const path: OrderStatus[] = ['CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']
  const reached = status === 'CANCELLED' || status === 'RETURNED' ? [] : path.slice(0, path.indexOf(status) + 1)
  reached.forEach((s, k) =>
    events.push({ id: `${id}-ev-${k + 2}`, status: s, note: null, visibleToCustomer: true, by: { id: 'user-owner', name: 'Ayesha Owner' }, at: iso((seed.minutesAgo ?? n * 37) - (k + 1) * 5) }),
  )
  if (status === 'CANCELLED' || status === 'RETURNED') {
    events.push({ id: `${id}-ev-2`, status, note: status === 'CANCELLED' ? 'Customer cancelled on the phone' : null, visibleToCustomer: true, by: { id: 'user-owner', name: 'Ayesha Owner' }, at: iso() })
  }
  const order: OrderDetail = {
    id,
    number: `NX-${10000 + n}`,
    status,
    paymentStatus: seed.paymentStatus ?? (status === 'DELIVERED' ? 'PAID' : status === 'RETURNED' ? 'REFUNDED' : 'UNPAID'),
    allowedNext: seed.allowedNext ?? ORDER_TRANSITIONS[status],
    customer,
    shipping: {
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      address: seed.address ?? `House ${n}, Street 4, Block C, Gulberg III`,
      city: seed.city ?? 'Lahore',
      province: seed.province ?? 'Punjab',
      postalCode: '54660',
    },
    customerNote: seed.customerNote ?? null,
    courier: seed.courier ?? (['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(status) ? 'TCS' : null),
    trackingNumber: seed.trackingNumber ?? (['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(status) ? `7731${n}2290` : null),
    items,
    subtotal: 0,
    discount: seed.discount ?? 0,
    discountCode: seed.discountCode ?? null,
    shippingFee: seed.shippingFee ?? 0,
    total: 0,
    events,
    returns: seed.returns ?? [],
    createdAt,
    updatedAt: createdAt,
  }
  recompute(order)
  state.orders.push(order)
  return order
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const error = (route: Route, status: number, code: string, message: string, fields?: Record<string, string>) =>
  json(route, status, { statusCode: status, code, message, fields })

const OPEN_RETURN = ['REQUESTED', 'APPROVED', 'RECEIVED']

export function listItem(o: OrderDetail): OrderListItem {
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    paymentStatus: o.paymentStatus,
    customer: { id: o.customer.id, name: o.customer.name, phone: o.customer.phone },
    city: o.shipping.city,
    itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
    total: o.total,
    hasOpenReturn: o.returns.some((r) => OPEN_RETURN.includes(r.status)),
    createdAt: o.createdAt,
  }
}

function publicOrder(state: MockOrders, o: OrderDetail): OrderDetail {
  const copy: OrderDetail = structuredClone(o)
  if (!can(state.role, 'costs.view')) {
    delete copy.profit
    copy.items = copy.items.map(({ unitCost: _u, ...rest }) => rest)
  }
  return copy
}

function filterOrders(state: MockOrders, url: URL, withStatus: boolean) {
  const q = url.searchParams.get('q')?.toLowerCase()
  const status = url.searchParams.get('status')
  const pay = url.searchParams.get('paymentStatus')
  const from = url.searchParams.get('from')
  const to = url.searchParams.get('to')
  const hasReturn = url.searchParams.get('hasReturn') === 'true'
  return state.orders.filter((o) => {
    const day = o.createdAt.slice(0, 10)
    return (
      (!q ||
        [o.number, o.customer.name, o.customer.phone, o.customer.email ?? '', ...o.items.map((i) => i.sku)].some((v) => v.toLowerCase().includes(q))) &&
      (!withStatus || !status || o.status === status) &&
      (!pay || o.paymentStatus === pay) &&
      (!from || day >= from) &&
      (!to || day <= to) &&
      (!hasReturn || o.returns.length > 0)
    )
  })
}

export interface OrdersMock {
  state: MockOrders
  /** Every API request made (method + path with query + JSON body) */
  calls: { method: string; path: string; body: unknown }[]
  /** Override one route: return true when handled */
  override(fn: (req: Request, route: Route, url: URL) => Promise<boolean> | boolean): void
}

/**
 * Signs the browser in as `state.role` (cookie for the proxy + mocked /auth/me) and serves every /api call
 * from `state`. Pass a BrowserContext to share one state between tabs.
 */
export async function mockOrdersApi(target: Page | BrowserContext, state: MockOrders): Promise<OrdersMock> {
  const context = 'context' in target ? target.context() : target
  await context.addCookies([{ name: 'nx_rt', value: 'mock-refresh', url: ADMIN_URL }])
  const calls: OrdersMock['calls'] = []
  const overrides: Parameters<OrdersMock['override']>[0][] = []

  await target.route('**/api/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.replace(/^\/api/, '')
    const method = req.method()
    let body: unknown
    try {
      body = req.postDataJSON()
    } catch {
      body = req.postData()
    }
    calls.push({ method, path: `${path}${url.search}`, body })
    for (const fn of overrides) if (await fn(req, route, url)) return
    await handle(state, route, method, path, url, (body ?? {}) as Record<string, unknown>)
  })
  return { state, calls, override: (fn) => void overrides.push(fn) }
}

function addEvent(state: MockOrders, o: OrderDetail, status: OrderStatus, note: unknown, visible: unknown) {
  o.events.push({
    id: `${o.id}-ev-${o.events.length + 1}-${state.seq++}`,
    status,
    note: typeof note === 'string' && note.trim() ? note.trim() : null,
    visibleToCustomer: visible !== false,
    by: { id: state.user.id, name: state.user.name },
    at: iso(),
  })
  o.updatedAt = iso()
}

async function handle(state: MockOrders, route: Route, method: string, path: string, url: URL, body: Record<string, unknown>) {
  const parts = path.split('/').filter(Boolean)
  if (path === '/auth/me') return json(route, 200, state.user)
  if (path.startsWith('/auth/')) return route.fulfill({ status: 204, body: '' })

  if (parts[0] === 'orders') {
    if (!can(state.role, 'orders.view')) return error(route, 403, 'FORBIDDEN', 'Not allowed')
    if (method === 'GET' && parts.length === 1) {
      const sort = url.searchParams.get('sort') ?? 'createdAt:desc'
      const [field, dir] = sort.split(':') as [keyof OrderListItem, 'asc' | 'desc']
      const list = filterOrders(state, url, true)
        .map(listItem)
        .sort((a, b) => {
          const x = a[field] as string | number
          const y = b[field] as string | number
          return (x < y ? -1 : x > y ? 1 : 0) * (dir === 'asc' ? 1 : -1)
        })
      const counts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>
      for (const o of filterOrders(state, url, false)) counts[o.status] += 1
      const page = Number(url.searchParams.get('page') ?? 1)
      const pageSize = Number(url.searchParams.get('pageSize') ?? 50)
      return json(route, 200, { items: list.slice((page - 1) * pageSize, page * pageSize), total: list.length, page, pageSize, counts })
    }
    const o = state.orders.find((x) => x.id === parts[1])
    if (!o) return error(route, 404, 'NOT_FOUND', 'Order not found')
    if (method === 'GET' && parts.length === 2) return json(route, 200, publicOrder(state, o))
    if (method === 'POST') {
      if (!can(state.role, 'orders.edit')) return error(route, 403, 'FORBIDDEN', 'Not allowed')
      if (parts[2] === 'status') {
        const to = body.status as OrderStatus
        if (!canMoveOrder(o.status, to)) {
          return error(route, 409, 'BAD_TRANSITION', `Order is ${o.status.toLowerCase()}; it can't move to ${String(to).toLowerCase()}`)
        }
        if (to === 'SHIPPED' && (!body.courier || !body.trackingNumber)) {
          return error(route, 400, 'VALIDATION', 'Courier and tracking number are needed', { trackingNumber: 'Courier and tracking number are needed to mark as shipped' })
        }
        o.status = to
        o.allowedNext = ORDER_TRANSITIONS[to]
        if (to === 'SHIPPED') {
          o.courier = String(body.courier)
          o.trackingNumber = String(body.trackingNumber)
        }
        if (to === 'CANCELLED') for (const i of o.items) state.stock[i.variantId] = (state.stock[i.variantId] ?? 0) + i.quantity
        addEvent(state, o, to, body.note, body.visibleToCustomer)
        return json(route, 200, publicOrder(state, o))
      }
      if (parts[2] === 'notes') {
        if (typeof body.note !== 'string' || !body.note.trim()) return error(route, 400, 'VALIDATION', 'Invalid input', { note: 'Required' })
        addEvent(state, o, o.status, body.note, body.visibleToCustomer === true)
        return json(route, 200, publicOrder(state, o))
      }
      if (parts[2] === 'payment') {
        if (o.paymentStatus !== 'UNPAID' || !['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(o.status)) {
          return error(route, 409, 'BAD_PAYMENT', 'Payment can only be recorded once, after the order ships')
        }
        o.paymentStatus = 'PAID'
        addEvent(state, o, o.status, 'Payment received', false)
        return json(route, 200, publicOrder(state, o))
      }
    }
  }

  return error(route, 404, 'NOT_FOUND', `No mock for ${method} ${path}`)
}

/** A believable list: 14 orders across every status (2 pending, 1 with an open return). */
export function seedVariety(state: MockOrders) {
  const people = [
    ['Ali Raza', 'Lahore'],
    ['Fatima Noor', 'Karachi'],
    ['Usman Tariq', 'Islamabad'],
    ['Zainab Malik', 'Rawalpindi'],
    ['Hassan Javed', 'Faisalabad'],
    ['Mehwish Iqbal', 'Multan'],
    ['Saad Khan', 'Peshawar'],
    ['Ayesha Siddiqui', 'Lahore'],
    ['Bilal Ahmed', 'Karachi'],
    ['Hina Shah', 'Hyderabad'],
    ['Kamran Akmal', 'Sialkot'],
    ['Rabia Anwar', 'Gujranwala'],
    ['Imran Butt', 'Lahore'],
    ['Sara Qureshi', 'Islamabad'],
  ] as const
  const statuses: OrderStatus[] = ['PENDING', 'PENDING', 'CONFIRMED', 'PACKED', 'SHIPPED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERED', 'DELIVERED', 'CANCELLED', 'RETURNED', 'CONFIRMED', 'DELIVERED']
  const items: ItemSeed[][] = [
    [{ productName: 'Aura 14', variantName: 'Obsidian · 16GB · 512GB', sku: 'NX-AURA14-16-512', unitPrice: 289_999_00, unitCost: 182_500_00 }],
    [{ productName: 'Aura 16 Pro', variantName: 'Graphite · 32GB · 1TB', sku: 'NX-AURA16-32-1T', unitPrice: 459_000_00, unitCost: 312_000_00 }],
    [
      { productName: 'Halo 13 Air', variantName: 'Silver · 16GB · 512GB', sku: 'NX-HALO13-16-512', unitPrice: 219_500_00, unitCost: 139_900_00 },
      { productName: 'Vega 27 Display', variantName: 'Matte · 4K', sku: 'NX-VEGA27-MATTE', unitPrice: 139_000_00, unitCost: 96_500_00 },
    ],
    [{ productName: 'Titan Tower', variantName: 'RTX 4080 · 64GB', sku: 'NX-TITAN-RTX-4080', unitPrice: 749_000_00, unitCost: 525_000_00 }],
    [{ productName: 'Nova 15', variantName: 'Slate · 16GB · 512GB', sku: 'NX-NOVA15-16-512', unitPrice: 174_999_00, unitCost: 121_000_00, quantity: 2 }],
  ]
  people.forEach(([name, city], k) => {
    addOrder(state, {
      status: statuses[k],
      customer: { name, orderCount: 1 + (k % 3), hasAccount: k % 2 === 0 },
      city,
      items: items[k % items.length],
      minutesAgo: 20 + k * 190,
      shippingFee: k % 4 === 0 ? 500_00 : 0,
      returns: k === 9 ? [{ id: 'ret-1', status: 'REQUESTED', refundAmount: 0, createdAt: iso(30) }] : [],
    })
  })
}

/** The page fits the viewport width (no sideways page scroll). Tables may scroll inside their own box. */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(0)
}

export const PHONE = { width: 390, height: 844 }

// ---------- Real API: orders in noctis_test ----------

/** Why the real-API order specs can't run yet, or null when the backend and tables are ready. */
export async function ordersApiBlocker(): Promise<string | null> {
  if (!apiBuilt) return API_NOT_BUILT
  for (const r of ['/orders/x/status', '/orders/x/notes', '/orders/x/payment', '/checkout']) {
    if (!(await apiHasRoute(r))) return `API has no POST ${r} yet (noctis-api/dist not rebuilt with the phase 4 orders module)`
  }
  for (const t of ['Order', 'OrderItem', 'OrderEvent', 'Customer', 'Variant']) {
    if (!(await tableExists(t))) return `table "${t}" does not exist in noctis_test yet`
  }
  return null
}

/** A run-unique Pakistani mobile ("03" + 9 digits). */
export function uniquePhone(): string {
  return `03${String(Date.now() * 1000 + Math.floor(Math.random() * 1000)).slice(-9)}`
}

export interface CheckoutOrder {
  id: string
  number: string
  total: number
}

/**
 * Places an order through the real public checkout (quote first so expectedTotal matches), then looks up its id.
 * Checkout is rate limited (10/min per IP), so specs use it sparingly and insert the rest with insertOrder().
 */
export async function checkoutOrder(
  page: Page,
  lines: { variantId: string; quantity: number }[],
  shopper: { name: string; phone: string; city?: string; email?: string },
): Promise<CheckoutOrder> {
  const quote = await page.request.post('/api/checkout/quote', { headers: CSRF, data: { lines } })
  expect(quote.status(), `checkout quote: ${await quote.text()}`).toBe(200)
  const { total } = (await quote.json()) as { total: number }
  const res = await page.request.post('/api/checkout', {
    headers: CSRF,
    data: {
      name: shopper.name,
      phone: shopper.phone,
      email: shopper.email,
      address: 'House 12, Street 4, Block C, Gulberg III',
      city: shopper.city ?? 'Lahore',
      province: 'Punjab',
      lines,
      expectedTotal: total,
    },
  })
  expect(res.status(), `checkout: ${await res.text()}`).toBe(201)
  const { number } = (await res.json()) as { number: string }
  const row = await db().order.findUniqueOrThrow({ where: { number }, select: { id: true, total: true } })
  return { id: row.id, number, total: row.total }
}

/**
 * Inserts a PENDING order straight into noctis_test the way checkout does (number from "Order_number_seq",
 * price/cost snapshot, stock taken with a SALE movement, first "Order placed" event).
 */
export async function insertOrder(
  variants: { id: string; quantity: number }[],
  shopper: { name: string; phone: string; city?: string },
): Promise<CheckoutOrder> {
  const prisma = db()
  return prisma.$transaction(async (tx: typeof prisma) => {
    const phone = `+92${shopper.phone.replace(/\D/g, '').slice(-10)}`
    const customer =
      (await tx.customer.findUnique({ where: { phone } })) ?? (await tx.customer.create({ data: { name: shopper.name, phone } }))
    const [{ n }] = (await tx.$queryRawUnsafe(`SELECT nextval('"Order_number_seq"') AS "n"`)) as { n: bigint }[]
    const rows = await tx.variant.findMany({ where: { id: { in: variants.map((v) => v.id) } }, include: { product: true } })
    const items = variants.map((v) => {
      const row = rows.find((r: { id: string }) => r.id === v.id)
      return {
        variantId: v.id,
        productName: row.product.name,
        variantName: row.name,
        sku: row.sku,
        unitPrice: row.price,
        unitCost: row.costPrice,
        quantity: v.quantity,
        lineTotal: row.price * v.quantity,
      }
    })
    const subtotal = items.reduce((s, i) => s + i.lineTotal, 0)
    const order = await tx.order.create({
      data: {
        number: `NX-${n}`,
        customerId: customer.id,
        subtotal,
        total: subtotal,
        shipName: shopper.name,
        shipPhone: phone,
        shipAddress: 'House 12, Street 4, Block C, Gulberg III',
        shipCity: shopper.city ?? 'Lahore',
        shipProvince: 'Punjab',
        items: { create: items },
        events: { create: [{ status: 'PENDING', note: 'Order placed', visibleToCustomer: true }] },
      },
    })
    for (const i of items) {
      await tx.variant.update({ where: { id: i.variantId }, data: { stock: { decrement: i.quantity } } })
      await tx.stockMovement.create({ data: { variantId: i.variantId, type: 'SALE', quantity: -i.quantity, orderId: order.id } })
    }
    return { id: order.id, number: order.number, total: order.total }
  })
}

/** Removes orders (and their customers) created for these phones; run before the catalogue cleanup. */
export async function cleanupOrders(phones: string[]) {
  const prisma = db()
  const full = phones.map((p) => `+92${p.replace(/\D/g, '').slice(-10)}`)
  const customers = await prisma.customer.findMany({ where: { phone: { in: full } }, select: { id: true } })
  const ids = customers.map((c: { id: string }) => c.id)
  const orders = await prisma.order.findMany({ where: { customerId: { in: ids } }, select: { id: true } })
  const orderIds = orders.map((o: { id: string }) => o.id)
  await prisma.returnItem.deleteMany({ where: { return: { orderId: { in: orderIds } } } })
  await prisma.returnRequest.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.stockMovement.deleteMany({ where: { orderId: { in: orderIds } } })
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } })
  await prisma.customer.deleteMany({ where: { id: { in: ids } } })
}
