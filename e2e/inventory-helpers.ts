import { expect, type Page, type Request, type Route } from '@playwright/test'
import {
  can,
  type CategoryNode,
  type InventoryRow,
  type PurchaseOrderDto,
  type Role,
  type SessionUser,
  type StockMovementDto,
  type SupplierDto,
} from '../src/shared'
import { db, tableExists } from './db'
import { ADMIN_URL, API_NOT_BUILT, apiBuilt } from './env'
import { apiHasRoute } from './helpers'

/**
 * In-memory stand-in for the phase 2 API (inventory, suppliers, purchase orders) behind page.route,
 * so the inventory and purchasing UI can be tested while the backend is still being built.
 * It follows docs/catalog-contract.md: paisa money, Page<T> answers, costs hidden without costs.view,
 * NEGATIVE_STOCK / IN_USE / NOT_DRAFT / BAD_STATUS errors.
 */

const NAMES: Record<Role, string> = {
  OWNER: 'Ayesha Owner',
  MANAGER: 'Hamza Manager',
  ACCOUNTANT: 'Sana Accountant',
  STAFF: 'Bilal Staff',
}

export interface MockState {
  role: Role
  user: SessionUser
  categories: CategoryNode[]
  /** Full rows, including costPrice (stripped per role when answered) */
  rows: (InventoryRow & { costPrice: number; categoryId: string })[]
  movements: Record<string, StockMovementDto[]>
  suppliers: SupplierDto[]
  orders: PurchaseOrderDto[]
  seq: number
}

const iso = (minutesAgo = 0) => new Date(Date.now() - minutesAgo * 60_000).toISOString()

function category(id: string, name: string): CategoryNode {
  return { id, name, slug: name.toLowerCase(), description: null, image: null, sortOrder: 0, active: true, productCount: 1, subcategories: [] }
}

export interface RowSeed {
  sku: string
  product: string
  variant: string
  stock: number
  lowStockAt?: number
  cost?: number
  categoryId?: string
}

/** A small catalogue: 3 laptops in 2 categories, one low and one out of stock. */
export const DEFAULT_ROWS: RowSeed[] = [
  { sku: 'NX-AURA-16-512', product: 'Aura 14', variant: '16GB / 512GB', stock: 12, lowStockAt: 3, cost: 180_000_00, categoryId: 'cat-laptops' },
  { sku: 'NX-AURA-32-1T', product: 'Aura 14', variant: '32GB / 1TB', stock: 2, lowStockAt: 3, cost: 240_000_00, categoryId: 'cat-laptops' },
  { sku: 'NX-VEGA-27', product: 'Vega 27 Display', variant: 'Matte', stock: 0, lowStockAt: 2, cost: 95_000_00, categoryId: 'cat-displays' },
]

export function createState(role: Role, seeds: RowSeed[] = DEFAULT_ROWS): MockState {
  const categories = [category('cat-laptops', 'Laptops'), category('cat-displays', 'Displays')]
  const rows = seeds.map((s, i) => ({
    variantId: `var-${i + 1}`,
    sku: s.sku,
    variantName: s.variant,
    productId: `prod-${s.product}`,
    productName: s.product,
    category: categories.find((c) => c.id === (s.categoryId ?? 'cat-laptops'))?.name ?? 'Laptops',
    categoryId: s.categoryId ?? 'cat-laptops',
    image: null,
    stock: s.stock,
    lowStockAt: s.lowStockAt ?? 3,
    lowStock: s.stock <= (s.lowStockAt ?? 3),
    costPrice: s.cost ?? 100_000_00,
    updatedAt: iso(60),
  }))
  return {
    role,
    user: { id: `user-${role.toLowerCase()}`, name: NAMES[role], email: `${role.toLowerCase()}@noctis.test`, role },
    categories,
    rows,
    movements: Object.fromEntries(rows.map((r) => [r.variantId, []])),
    suppliers: [],
    orders: [],
    seq: 1,
  }
}

export function addSupplier(state: MockState, name: string, extra: Partial<SupplierDto> = {}): SupplierDto {
  const s: SupplierDto = {
    id: `sup-${state.seq++}`,
    name,
    contactName: null,
    phone: null,
    email: null,
    address: null,
    notes: null,
    purchaseCount: 0,
    createdAt: iso(120),
    ...extra,
  }
  state.suppliers.push(s)
  return s
}

export function addOrder(
  state: MockState,
  supplier: SupplierDto,
  items: { variantId: string; quantity: number; unitCost: number }[],
  status: PurchaseOrderDto['status'] = 'DRAFT',
): PurchaseOrderDto {
  const n = state.orders.length + 1
  const po: PurchaseOrderDto = {
    id: `po-${n}`,
    number: `PO-${String(n).padStart(5, '0')}`,
    status,
    supplier: { id: supplier.id, name: supplier.name },
    notes: null,
    itemCount: 0,
    unitCount: 0,
    total: 0,
    orderedAt: status === 'DRAFT' ? null : iso(30),
    receivedAt: status === 'RECEIVED' ? iso(10) : null,
    createdAt: iso(60),
    items: [],
  }
  setItems(state, po, items)
  state.orders.push(po)
  supplier.purchaseCount += 1
  return po
}

function setItems(state: MockState, po: PurchaseOrderDto, items: { variantId: string; quantity: number; unitCost: number }[]) {
  po.items = items.map((i, k) => {
    const row = state.rows.find((r) => r.variantId === i.variantId)!
    return {
      id: `${po.id}-item-${k + 1}`,
      variantId: i.variantId,
      sku: row.sku,
      productName: row.productName,
      variantName: row.variantName,
      quantity: i.quantity,
      unitCost: i.unitCost,
    }
  })
  po.itemCount = po.items.length
  po.unitCount = po.items.reduce((s, i) => s + i.quantity, 0)
  po.total = po.items.reduce((s, i) => s + i.quantity * (i.unitCost ?? 0), 0)
}

/** Adds a movement to a variant's history (newest first) and moves its stock. */
export function addMovement(
  state: MockState,
  variantId: string,
  m: Pick<StockMovementDto, 'type' | 'quantity'> & Partial<StockMovementDto>,
) {
  const row = state.rows.find((r) => r.variantId === variantId)!
  row.stock += m.quantity
  row.lowStock = row.stock <= row.lowStockAt
  row.updatedAt = iso()
  const movement: StockMovementDto = {
    id: `mv-${state.seq++}`,
    unitCost: null,
    note: null,
    reference: null,
    by: { id: state.user.id, name: state.user.name },
    createdAt: iso(),
    balance: row.stock,
    ...m,
  }
  state.movements[variantId]!.unshift(movement)
  return movement
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

const error = (route: Route, status: number, code: string, message: string, fields?: Record<string, string>) =>
  json(route, status, { statusCode: status, code, message, fields })

function paginate<T>(items: T[], url: URL) {
  const page = Number(url.searchParams.get('page') ?? 1)
  const pageSize = Number(url.searchParams.get('pageSize') ?? 50)
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize }
}

function publicRow(state: MockState, row: MockState['rows'][number]): InventoryRow {
  const { categoryId: _c, costPrice, ...rest } = row
  return can(state.role, 'costs.view') ? { ...rest, costPrice } : rest
}

export interface MockApi {
  state: MockState
  /** Every API request the page made (method + path with query) */
  calls: { method: string; path: string; body: unknown }[]
  /** Override one route: return true when handled */
  override(fn: (req: Request, route: Route, url: URL) => Promise<boolean> | boolean): void
}

/** Signs the browser in as `role` (cookie for the proxy + mocked /auth/me) and serves every /api call from `state`. */
export async function mockApi(page: Page, state: MockState): Promise<MockApi> {
  await page.context().addCookies([{ name: 'nx_rt', value: 'mock-refresh', url: ADMIN_URL }])
  const calls: MockApi['calls'] = []
  const overrides: Parameters<MockApi['override']>[0][] = []

  await page.route('**/api/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname.replace(/^\/api/, '')
    const method = req.method()
    let body: unknown = undefined
    try {
      body = req.postDataJSON()
    } catch {
      body = req.postData()
    }
    calls.push({ method, path: `${path}${url.search}`, body })
    for (const fn of overrides) if (await fn(req, route, url)) return
    await handle(state, route, method, path, url, body as Record<string, unknown>)
  })

  return { state, calls, override: (fn) => void overrides.push(fn) }
}

async function handle(state: MockState, route: Route, method: string, path: string, url: URL, body: Record<string, unknown>) {
  const role = state.role
  const parts = path.split('/').filter(Boolean)

  if (path === '/auth/me') return json(route, 200, state.user)
  if (path.startsWith('/auth/')) return route.fulfill({ status: 204, body: '' })
  if (path === '/catalog/categories') return json(route, 200, { items: state.categories })

  // ---------- inventory ----------
  if (parts[0] === 'inventory') {
    if (method === 'GET' && parts.length === 1) {
      const q = url.searchParams.get('q')?.toLowerCase()
      const low = url.searchParams.get('lowStock') === 'true'
      const cat = url.searchParams.get('categoryId')
      const rows = state.rows.filter(
        (r) =>
          (!q || `${r.sku} ${r.productName} ${r.variantName}`.toLowerCase().includes(q)) &&
          (!low || r.stock <= r.lowStockAt) &&
          (!cat || r.categoryId === cat),
      )
      return json(route, 200, paginate(rows.map((r) => publicRow(state, r)), url))
    }
    if (method === 'POST' && parts[1] === 'adjust') {
      if (!can(role, 'inventory.adjust')) return error(route, 403, 'FORBIDDEN', 'Not allowed')
      const row = state.rows.find((r) => r.variantId === body.variantId)
      if (!row) return error(route, 404, 'NOT_FOUND', 'Variant not found')
      const qty = Number(body.quantity)
      if (row.stock + qty < 0) {
        return error(route, 409, 'NEGATIVE_STOCK', `Only ${row.stock} in stock`, { quantity: `Only ${row.stock} in stock: you can remove at most ${row.stock}` })
      }
      addMovement(state, row.variantId, { type: 'ADJUSTMENT', quantity: qty, note: String(body.note) })
      return json(route, 201, publicRow(state, row))
    }
    if (method === 'GET' && parts[2] === 'movements') {
      const list = state.movements[parts[1]!]
      if (!list) return error(route, 404, 'NOT_FOUND', 'Variant not found')
      const visible = can(role, 'costs.view') ? list : list.map(({ unitCost: _u, ...m }) => m)
      return json(route, 200, paginate(visible, url))
    }
  }

  // ---------- suppliers ----------
  if (parts[0] === 'suppliers') {
    if (!can(role, 'purchasing.manage')) return error(route, 403, 'FORBIDDEN', 'Not allowed')
    if (method === 'GET' && parts.length === 1) {
      const q = url.searchParams.get('q')?.toLowerCase()
      const list = state.suppliers.filter(
        (s) => !q || [s.name, s.contactName, s.phone, s.email].some((v) => v?.toLowerCase().includes(q)),
      )
      return json(route, 200, paginate(list, url))
    }
    if (method === 'POST') {
      const clean = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
      const s = addSupplier(state, String(body.name), {
        contactName: clean(body.contactName),
        phone: clean(body.phone),
        email: clean(body.email),
        address: clean(body.address),
        notes: clean(body.notes),
        createdAt: iso(),
      })
      return json(route, 201, s)
    }
    const s = state.suppliers.find((x) => x.id === parts[1])
    if (!s) return error(route, 404, 'NOT_FOUND', 'Supplier not found')
    if (method === 'PATCH') {
      for (const [k, v] of Object.entries(body)) (s as unknown as Record<string, unknown>)[k] = v === '' ? null : v
      return json(route, 200, s)
    }
    if (method === 'DELETE') {
      if (s.purchaseCount > 0) return error(route, 409, 'IN_USE', 'Supplier has purchase orders')
      state.suppliers = state.suppliers.filter((x) => x.id !== s.id)
      return route.fulfill({ status: 204, body: '' })
    }
  }

  // ---------- purchase orders ----------
  if (parts[0] === 'purchase-orders') {
    if (!can(role, 'purchasing.manage')) return error(route, 403, 'FORBIDDEN', 'Not allowed')
    if (method === 'GET' && parts.length === 1) {
      const status = url.searchParams.get('status')
      const supplierId = url.searchParams.get('supplierId')
      const list = [...state.orders]
        .reverse()
        .filter((p) => (!status || p.status === status) && (!supplierId || p.supplier.id === supplierId))
      return json(route, 200, paginate(list, url))
    }
    const items = (body?.items ?? []) as { variantId: string; quantity: number; unitCost: number }[]
    const duplicate = items.length !== new Set(items.map((i) => i.variantId)).size
    if (method === 'POST' && parts.length === 1) {
      if (duplicate) return error(route, 400, 'VALIDATION', 'Each product variant only once', { items: 'Each product variant only once' })
      const supplier = state.suppliers.find((s) => s.id === body.supplierId)
      if (!supplier) return error(route, 400, 'VALIDATION', 'Choose a supplier', { supplierId: 'Choose a supplier' })
      const po = addOrder(state, supplier, items)
      po.notes = (body.notes as string | undefined) ?? null
      return json(route, 201, po)
    }
    const po = state.orders.find((p) => p.id === parts[1])
    if (!po) return error(route, 404, 'NOT_FOUND', 'Purchase order not found')
    if (method === 'GET') return json(route, 200, po)
    if (method === 'PATCH') {
      if (po.status !== 'DRAFT') return error(route, 409, 'NOT_DRAFT', 'Only draft purchase orders can be edited')
      const supplier = state.suppliers.find((s) => s.id === body.supplierId) ?? state.suppliers.find((s) => s.id === po.supplier.id)!
      po.supplier = { id: supplier.id, name: supplier.name }
      po.notes = (body.notes as string | undefined) ?? null
      setItems(state, po, items)
      return json(route, 200, po)
    }
    if (method === 'POST') {
      const action = parts[2]
      const bad = () => error(route, 409, 'BAD_STATUS', `This purchase order is ${po.status.toLowerCase()}`)
      if (action === 'order') {
        if (po.status !== 'DRAFT') return bad()
        po.status = 'ORDERED'
        po.orderedAt = iso()
      } else if (action === 'receive') {
        if (po.status !== 'ORDERED') return bad()
        po.status = 'RECEIVED'
        po.receivedAt = iso()
        for (const item of po.items) {
          addMovement(state, item.variantId, {
            type: 'PURCHASE',
            quantity: item.quantity,
            unitCost: item.unitCost ?? null,
            reference: { kind: 'purchase', id: po.id, number: po.number },
          })
        }
      } else if (action === 'cancel') {
        if (po.status !== 'DRAFT' && po.status !== 'ORDERED') return bad()
        po.status = 'CANCELLED'
      }
      return json(route, 200, po)
    }
  }

  return error(route, 404, 'NOT_FOUND', `No mock for ${method} ${path}`)
}

/** The page fits the viewport width (no sideways page scroll). Tables may scroll inside their own box. */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(0)
}

export const PHONE = { width: 390, height: 844 }

// ---------- Real API: catalogue rows for the inventory / purchasing flows ----------

export interface SeededVariant {
  id: string
  sku: string
  name: string
  productName: string
}

export interface SeededCatalog {
  run: string
  categoryId: string
  variants: SeededVariant[]
  /** Removes everything this run created (movements, POs, suppliers, catalogue rows) */
  cleanup(): Promise<void>
}

/**
 * Creates one category › subcategory, one brand and one ACTIVE product with the given variants directly in
 * noctis_test (the products UI belongs to another spec). SKUs are prefixed with a run id so specs never clash.
 */
export async function seedCatalog(
  variants: { suffix: string; name: string; stock: number; lowStockAt?: number; costPrice?: number }[],
  label = 'Inventory',
): Promise<SeededCatalog> {
  const prisma = db()
  const run = `${label.slice(0, 3).toUpperCase()}${Date.now().toString(36).toUpperCase()}`
  const slug = run.toLowerCase()
  const category = await prisma.category.create({ data: { name: `E2E ${label} ${run}`, slug: `e2e-${slug}` } })
  const sub = await prisma.subcategory.create({ data: { categoryId: category.id, name: 'Laptops', slug: `e2e-${slug}-laptops` } })
  const brand = await prisma.brand.create({ data: { name: `E2E Brand ${run}`, slug: `e2e-brand-${slug}` } })
  const productName = `E2E ${label} Book ${run}`
  const product = await prisma.product.create({
    data: {
      subcategoryId: sub.id,
      brandId: brand.id,
      name: productName,
      slug: `e2e-book-${slug}`,
      blurb: 'Seeded by the admin e2e suite.',
      status: 'ACTIVE',
    },
  })
  const created: SeededVariant[] = []
  for (const [i, v] of variants.entries()) {
    const sku = `${run}-${v.suffix}`
    const row = await prisma.variant.create({
      data: {
        productId: product.id,
        sku,
        name: v.name,
        options: {},
        price: 300_000_00,
        costPrice: v.costPrice ?? 200_000_00,
        stock: v.stock,
        lowStockAt: v.lowStockAt ?? 3,
        sortOrder: i,
      },
    })
    created.push({ id: row.id, sku, name: v.name, productName })
  }

  const variantIds = created.map((v) => v.id)
  return {
    run,
    categoryId: category.id,
    variants: created,
    async cleanup() {
      const orders = await prisma.purchaseOrder.findMany({
        where: { items: { some: { variantId: { in: variantIds } } } },
        select: { id: true, supplierId: true },
      })
      await prisma.stockMovement.deleteMany({ where: { variantId: { in: variantIds } } })
      await prisma.purchaseOrderItem.deleteMany({ where: { purchaseId: { in: orders.map((o: { id: string }) => o.id) } } })
      await prisma.purchaseOrder.deleteMany({ where: { id: { in: orders.map((o: { id: string }) => o.id) } } })
      await prisma.purchaseOrder.deleteMany({ where: { supplier: { name: { startsWith: `E2E ${run}` } } } })
      await prisma.supplier.deleteMany({ where: { name: { startsWith: `E2E ${run}` } } })
      await prisma.variant.deleteMany({ where: { id: { in: variantIds } } })
      await prisma.product.deleteMany({ where: { id: product.id } })
      await prisma.brand.deleteMany({ where: { id: brand.id } })
      await prisma.subcategory.deleteMany({ where: { id: sub.id } })
      await prisma.category.deleteMany({ where: { id: category.id } })
    },
  }
}

/** Why a real-API spec can't run yet, or null when the backend and tables are ready. */
export async function realApiBlocker(routes: string[], tables: string[]): Promise<string | null> {
  if (!apiBuilt) return API_NOT_BUILT
  for (const r of routes) if (!(await apiHasRoute(r))) return `API has no POST ${r} yet (noctis-api/dist not rebuilt with phase 2)`
  for (const t of tables) if (!(await tableExists(t))) return `table "${t}" does not exist in noctis_test yet`
  return null
}
