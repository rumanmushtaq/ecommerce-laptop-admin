import { expect, type Page, type Request, type Route } from '@playwright/test'
import {
  can,
  expenseCategorySchema,
  expenseCategoryUpdateSchema,
  expenseSchema,
  recurringExpenseSchema,
  recurringExpenseUpdateSchema,
  type DashboardStats,
  type ExpenseCategoryDto,
  type ExpenseDto,
  type PaymentMethod,
  type ProfitMonth,
  type ProfitReport,
  type RecurringExpenseDto,
  type Role,
  type SessionUser,
} from '../src/shared'
import { PNG_1PX } from './catalog-helpers'
import { ADMIN_URL } from './env'

/**
 * In-memory stand-in for the phase 5 money API (noctis-api/docs/money-content-contract.md) behind page.route:
 * expense categories, expenses (filters, totalAmount, CSV), recurring expenses (+ run), the dashboard and the
 * profit report. Bodies are checked with the same shared zod schemas the API uses; permissions follow
 * src/shared/roles.ts (grossProfit only for costs.view, expenses only for expenses.view).
 */

const NAMES: Record<Role, string> = {
  OWNER: 'Ayesha Owner',
  MANAGER: 'Hamza Manager',
  ACCOUNTANT: 'Sana Accountant',
  STAFF: 'Bilal Staff',
}

// ---------- Karachi calendar (same rules as the app) ----------

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' })
export const today = () => dayFmt.format(new Date())
export const thisMonth = () => today().slice(0, 7)
export function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export function addMonths(month: string, n: number) {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}
const daysIn = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}
const monthLong = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
/** "2026-12" → "December 2026" */
export const monthName = (month: string) => monthLong.format(new Date(`${month}-01T00:00:00Z`))

/** Paisa → "Rs 1,234" the way formatPKR prints it. */
export function rs(paisa: number) {
  const sign = paisa < 0 ? '-' : ''
  const abs = Math.abs(paisa)
  const text =
    abs % 100 === 0
      ? (abs / 100).toLocaleString('en-US')
      : (abs / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${sign}Rs ${text}`
}

// ---------- State ----------

export interface FinanceState {
  role: Role
  user: SessionUser
  categories: Omit<ExpenseCategoryDto, 'expenseCount' | 'recurringCount'>[]
  expenses: ExpenseDto[]
  recurring: Omit<RecurringExpenseDto, 'nextRunOn'>[]
  /** Dashboard answer per range (built from `days`), replaceable per test */
  dashboard: (days: number) => DashboardStats
  /** Profit report for the 12 months ending `to` */
  profit: (to: string, months: number) => ProfitReport
  uploads: number
  seq: number
}

export const CATEGORY_SEEDS: [string, string][] = [
  ['Delivery & courier', '#38bdf8'],
  ['Marketing', '#c084fc'],
  ['Other', '#a3a3a8'],
  ['Packaging', '#f59e0b'],
  ['Rent', '#ff7a1a'],
  ['Salaries', '#34d399'],
  ['Software', '#818cf8'],
  ['Utilities', '#f472b6'],
]

const catId = (name: string) => `cat-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`

/** Newest first: the four named rows, then 56 generated ones every other day (60 in all: two pages of 50). */
function seedExpenses(state: FinanceState) {
  const t = today()
  const named: [string, string, number, number, PaymentMethod, string | null, string | null][] = [
    // title, category, rupees*100, days ago, payment, vendor, note
    ['Shop rent', 'Rent', 150_000_00, 0, 'BANK_TRANSFER', 'Mr. Aslam (landlord)', 'Gulberg shop, monthly'],
    ['K-Electric bill', 'Utilities', 18_450_50, 1, 'JAZZCASH', 'K-Electric', null],
    ['Facebook ads', 'Marketing', 25_000_00, 2, 'CARD', 'Meta', 'Winter sale campaign'],
    ['TCS courier charges', 'Delivery & courier', 7_800_00, 3, 'CASH', 'TCS', null],
  ]
  const generated = ['Packaging', 'Salaries', 'Software', 'Utilities', 'Delivery & courier', 'Marketing', 'Rent']
  const methods: PaymentMethod[] = ['CASH', 'BANK_TRANSFER', 'CARD', 'JAZZCASH', 'EASYPAISA', 'OTHER']
  const rows: ExpenseDto[] = []
  const make = (title: string, cat: string, amount: number, daysAgo: number, pm: PaymentMethod, vendor: string | null, note: string | null): ExpenseDto => {
    const c = state.categories.find((x) => x.name === cat)!
    const id = `exp-${++state.seq}`
    const created = new Date(Date.now() - daysAgo * 86_400_000).toISOString()
    return {
      id,
      title,
      amount,
      date: addDays(t, -daysAgo),
      paymentMethod: pm,
      vendor,
      note,
      receipt: title === 'Shop rent' ? { url: '/api/uploads/receipts/seed-rent.png', publicId: 'local:receipts/seed-rent.png' } : null,
      category: { id: c.id, name: c.name, color: c.color },
      recurringId: title === 'Shop rent' ? 'rec-rent' : null,
      createdBy: { id: 'user-owner', name: 'Ayesha Owner' },
      createdAt: created,
      updatedAt: created,
    }
  }
  for (const n of named) rows.push(make(...n))
  for (let i = 0; i < 56; i++) {
    const cat = generated[i % generated.length]!
    rows.push(make(`${cat} expense ${String(i + 1).padStart(2, '0')}`, cat, (1_000 + ((i * 7919) % 40) * 500) * 100, 4 + i * 2, methods[i % methods.length]!, i % 3 ? null : `Vendor ${i}`, null))
  }
  return rows
}

function defaultDashboard(state: FinanceState) {
  return (days: number): DashboardStats => {
    const t = today()
    const salesByDay = Array.from({ length: days }, (_, i) => {
      const date = addDays(t, -(days - 1 - i))
      const orders = i % 5 === 3 ? 0 : (i * 7) % 4 + 1
      return { date, orders, revenue: orders * (150_000_00 + ((i * 31) % 9) * 10_000_00) }
    })
    const revenue = salesByDay.reduce((s, d) => s + d.revenue, 0)
    const orderCount = salesByDay.reduce((s, d) => s + d.orders, 0)
    const stats: DashboardStats = {
      rangeDays: days,
      revenue,
      // Revenue up 25%, orders down 20% on the window before
      previousRevenue: Math.round(revenue / 1.25),
      orderCount,
      previousOrderCount: Math.round(orderCount * 1.25),
      averageOrderValue: orderCount ? Math.round(revenue / orderCount) : 0,
      ordersToday: salesByDay.at(-1)!.orders,
      revenueToday: salesByDay.at(-1)!.revenue,
      toShip: 7,
      openReturns: 2,
      salesByDay,
      topProducts: [
        { productId: 'prod-aura', name: 'Aura 14', image: '/api/uploads/products/top-1.png', units: 18, revenue: 18 * 289_999_00 },
        { productId: 'prod-halo', name: 'Halo 13 Air', image: null, units: 11, revenue: 11 * 174_000_00 },
        { productId: 'prod-vega', name: 'Vega 27 Display', image: null, units: 6, revenue: 6 * 89_500_00 },
      ],
      lowStock: [
        { variantId: 'var-1', productId: 'prod-titan', productName: 'Titan Tower', variantName: 'RTX 4080 · 64GB', sku: 'NX-TITAN-RTX-4080', stock: 0, lowStockAt: 2 },
        { variantId: 'var-2', productId: 'prod-nova', productName: 'Nova 15', variantName: 'Slate · 32GB · 1TB', sku: 'NX-NOVA15-32-1T', stock: 2, lowStockAt: 3 },
      ],
      recentOrders: [
        { id: 'ord-10071', number: 'NX-10071', customerName: 'Sara Ahmed', total: 290_499_00, status: 'PENDING', createdAt: new Date(Date.now() - 20 * 60_000).toISOString() },
        { id: 'ord-10070', number: 'NX-10070', customerName: 'Bilal Khan', total: 174_500_00, status: 'SHIPPED', createdAt: new Date(Date.now() - 5 * 3_600_000).toISOString() },
        { id: 'ord-10069', number: 'NX-10069', customerName: 'Ayesha Malik', total: 90_000_00, status: 'DELIVERED', createdAt: new Date(Date.now() - 30 * 3_600_000).toISOString() },
      ],
    }
    if (can(state.role, 'costs.view')) stats.grossProfit = Math.round(revenue * 0.18)
    if (can(state.role, 'expenses.view')) {
      const from = addDays(t, -(days - 1))
      stats.expenses = state.expenses.filter((e) => e.date >= from && e.date <= t).reduce((s, e) => s + e.amount, 0)
    }
    return stats
  }
}

/** Twelve months, oldest first; the third month loses money (big marketing push). */
export function buildProfit(to: string, months: number, zero = false): ProfitReport {
  const list: ProfitMonth[] = Array.from({ length: months }, (_, i) => {
    const month = addMonths(to, -(months - 1 - i))
    if (zero) return { month, revenue: 0, shippingIncome: 0, discounts: 0, costOfGoods: 0, refunds: 0, grossProfit: 0, expenses: 0, netProfit: 0, deliveredOrders: 0 }
    const deliveredOrders = 8 + ((i * 5) % 7)
    const revenue = deliveredOrders * 200_000_00
    const refunds = i % 4 === 1 ? 174_000_00 : 0
    const costOfGoods = Math.round(revenue * 0.8)
    const grossProfit = revenue - refunds - costOfGoods
    const expenses = i === 2 ? grossProfit + 120_000_00 : 180_000_00 + i * 5_000_00
    return { month, revenue, shippingIncome: deliveredOrders * 500_00, discounts: i % 3 ? 0 : 10_000_00, costOfGoods, refunds, grossProfit, expenses, netProfit: grossProfit - expenses, deliveredOrders }
  })
  const sum = (k: keyof Omit<ProfitMonth, 'month'>) => list.reduce((s, m) => s + m[k], 0)
  const totals = {
    revenue: sum('revenue'),
    shippingIncome: sum('shippingIncome'),
    discounts: sum('discounts'),
    costOfGoods: sum('costOfGoods'),
    refunds: sum('refunds'),
    grossProfit: sum('grossProfit'),
    expenses: sum('expenses'),
    netProfit: sum('netProfit'),
    deliveredOrders: sum('deliveredOrders'),
  }
  const shares: [string, string, number][] = [
    ['Salaries', '#34d399', 0.42],
    ['Rent', '#ff7a1a', 0.3],
    ['Marketing', '#c084fc', 0.18],
    ['Utilities', '#f472b6', 0.07],
    ['Packaging', '#f59e0b', 0.03],
  ]
  return {
    months: list,
    totals,
    expensesByCategory: zero ? [] : shares.map(([name, color, p]) => ({ categoryId: catId(name), name, color, amount: Math.round(totals.expenses * p) })),
  }
}

export function createFinanceState(role: Role): FinanceState {
  const month = thisMonth()
  const state: FinanceState = {
    role,
    user: { id: `user-${role.toLowerCase()}`, name: NAMES[role], email: `${role.toLowerCase()}@noctis.test`, role } as SessionUser,
    categories: CATEGORY_SEEDS.map(([name, color]) => ({ id: catId(name), name, color })),
    expenses: [],
    recurring: [],
    dashboard: () => {
      throw new Error('set below')
    },
    profit: (to, months) => buildProfit(to, months),
    uploads: 0,
    seq: 100,
  }
  state.expenses = seedExpenses(state)
  const cat = (name: string) => {
    const c = state.categories.find((x) => x.name === name)!
    return { id: c.id, name: c.name, color: c.color }
  }
  const created = new Date(Date.now() - 90 * 86_400_000).toISOString()
  state.recurring = [
    // Already added this month
    { id: 'rec-rent', title: 'Shop rent', amount: 150_000_00, dayOfMonth: 1, paymentMethod: 'BANK_TRANSFER', active: true, category: cat('Rent'), lastRunOn: `${month}-01`, lastAddedOn: `${month}-01`, createdAt: created },
    // Due (day 1) and not yet added this month: "Run now" adds these two
    { id: 'rec-internet', title: 'PTCL internet', amount: 6_500_00, dayOfMonth: 1, paymentMethod: 'JAZZCASH', active: true, category: cat('Utilities'), lastRunOn: `${addMonths(month, -1)}-01`, lastAddedOn: `${addMonths(month, -1)}-01`, createdAt: created },
    { id: 'rec-cleaner', title: 'Cleaner salary', amount: 25_000_00, dayOfMonth: 1, paymentMethod: 'CASH', active: true, category: cat('Salaries'), lastRunOn: null, lastAddedOn: null, createdAt: created },
    // Paused
    { id: 'rec-adobe', title: 'Adobe subscription', amount: 9_000_00, dayOfMonth: 31, paymentMethod: 'CARD', active: false, category: cat('Software'), lastRunOn: `${addMonths(month, -3)}-28`, lastAddedOn: `${addMonths(month, -3)}-28`, createdAt: created },
  ]
  state.dashboard = defaultDashboard(state)
  return state
}

/** nextRunOn by the contract's rule (Karachi dates, 29–31 fall back to the month's last day). */
function nextRun(r: Omit<RecurringExpenseDto, 'nextRunOn'>): string | null {
  if (!r.active) return null
  const t = today()
  const month = t.slice(0, 7)
  const dueThis = `${month}-${String(Math.min(r.dayOfMonth, daysIn(month))).padStart(2, '0')}`
  const ranThisMonth = r.lastRunOn != null && r.lastRunOn >= `${month}-01`
  if (!ranThisMonth) return t >= dueThis ? t : dueThis
  const next = addMonths(month, 1)
  return `${next}-${String(Math.min(r.dayOfMonth, daysIn(next))).padStart(2, '0')}`
}

const recurringDto = (r: FinanceState['recurring'][number]): RecurringExpenseDto => ({ ...r, nextRunOn: nextRun(r) })

function categoryDto(state: FinanceState, c: FinanceState['categories'][number]): ExpenseCategoryDto {
  return {
    ...c,
    expenseCount: state.expenses.filter((e) => e.category.id === c.id).length,
    recurringCount: state.recurring.filter((r) => r.category.id === c.id).length,
  }
}

// ---------- Route handler ----------

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const fail = (route: Route, status: number, code: string, message: string, fields?: Record<string, string>) =>
  json(route, status, { statusCode: status, code, message, fields })

function zodFields(issues: { path: PropertyKey[]; message: string }[]) {
  const fields: Record<string, string> = {}
  for (const i of issues) fields[i.path.join('.')] ??= i.message
  return fields
}

function filterExpenses(state: FinanceState, url: URL) {
  const q = url.searchParams.get('q')?.trim().toLowerCase()
  const from = url.searchParams.get('from')
  const to = url.searchParams.get('to')
  const categoryId = url.searchParams.get('categoryId')
  const paymentMethod = url.searchParams.get('paymentMethod')
  const [field, dir] = (url.searchParams.get('sort') ?? 'date:desc').split(':') as ['date' | 'amount' | 'title' | 'createdAt', string]
  return state.expenses
    .filter((e) => !q || [e.title, e.vendor, e.note].some((v) => v?.toLowerCase().includes(q)))
    .filter((e) => (!from || e.date >= from) && (!to || e.date <= to))
    .filter((e) => !categoryId || e.category.id === categoryId)
    .filter((e) => !paymentMethod || e.paymentMethod === paymentMethod)
    .sort((a, b) => {
      const x = a[field]
      const y = b[field]
      const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
      return (dir === 'desc' ? -cmp : cmp) || b.createdAt.localeCompare(a.createdAt)
    })
}

const csvCell = (v: string | number | null) => {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export interface FinanceMockApi {
  state: FinanceState
  calls: { method: string; path: string; body: unknown }[]
  /** Runs before the in-memory API; return true when it answered the request. */
  override(fn: (req: Request, route: Route, url: URL) => Promise<boolean> | boolean): void
}

/** Signs the browser in as the state's role (cookie for the proxy + mocked /auth/me) and serves /api from `state`. */
export async function mockFinanceApi(page: Page, state: FinanceState): Promise<FinanceMockApi> {
  await page.context().addCookies([{ name: 'nx_rt', value: 'mock-refresh', url: ADMIN_URL }])
  const calls: FinanceMockApi['calls'] = []
  const overrides: Parameters<FinanceMockApi['override']>[0][] = []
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
    if (!(req.method() === 'GET' && path.startsWith('/uploads/'))) calls.push({ method: req.method(), path: `${path}${url.search}`, body })
    for (const fn of overrides) if (await fn(req, route, url)) return
    await handle(state, route, req.method(), path, url, body)
  })
  return { state, calls, override: (fn) => void overrides.push(fn) }
}

async function handle(state: FinanceState, route: Route, method: string, path: string, url: URL, body: unknown) {
  const parts = path.split('/').filter(Boolean)
  const role = state.role
  const forbidden = () => fail(route, 403, 'FORBIDDEN', 'Your role cannot do this')

  if (path === '/auth/me') return json(route, 200, state.user)
  if (path.startsWith('/auth/')) return route.fulfill({ status: 204, body: '' })

  // Uploads (local mode)
  if (path === '/uploads/sign' && method === 'POST') {
    const folder = (body as { folder?: string })?.folder
    if (folder !== 'receipts' || !can(role, 'expenses.edit')) return forbidden()
    return json(route, 200, { mode: 'local' })
  }
  if (path === '/uploads/local' && method === 'POST') {
    const n = ++state.uploads
    return json(route, 201, { url: `/api/uploads/receipts/upload-${n}.png`, publicId: `local:receipts/upload-${n}.png` })
  }
  if (parts[0] === 'uploads' && method === 'GET') return route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX })

  // Reports
  if (path === '/reports/dashboard' && method === 'GET') {
    if (!can(role, 'dashboard.view')) return forbidden()
    const days = Number(url.searchParams.get('days') ?? 30)
    if (![7, 30, 90].includes(days)) return fail(route, 400, 'VALIDATION', 'Use 7, 30 or 90', { days: 'Use 7, 30 or 90' })
    return json(route, 200, state.dashboard(days))
  }
  if ((path === '/reports/profit' || path === '/reports/profit.csv') && method === 'GET') {
    if (!can(role, 'reports.profit')) return forbidden()
    const to = url.searchParams.get('to') ?? thisMonth()
    const months = Number(url.searchParams.get('months') ?? 12)
    const report = state.profit(to, months)
    if (path === '/reports/profit') return json(route, 200, report)
    const head = 'Month,Delivered orders,Revenue (Rs),Refunds (Rs),Cost of goods (Rs),Gross profit (Rs),Expenses (Rs),Net profit (Rs)'
    const line = (label: string, m: Omit<ProfitMonth, 'month'>) =>
      [label, m.deliveredOrders, m.revenue / 100, m.refunds / 100, m.costOfGoods / 100, m.grossProfit / 100, m.expenses / 100, m.netProfit / 100].join(',')
    const csv = [head, ...report.months.map((m) => line(m.month, m)), line('Total', report.totals)].join('\n')
    return route.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', body: csv })
  }

  // Expense categories
  if (parts[0] === 'expense-categories') {
    if (!can(role, 'expenses.view')) return forbidden()
    if (method !== 'GET' && !can(role, 'expenses.edit')) return forbidden()
    const taken = (name: string, except?: string) =>
      state.categories.some((c) => c.id !== except && c.name.toLowerCase() === name.trim().toLowerCase())
    if (parts.length === 1 && method === 'GET') {
      return json(route, 200, { items: [...state.categories].sort((a, b) => a.name.localeCompare(b.name)).map((c) => categoryDto(state, c)) })
    }
    if (parts.length === 1 && method === 'POST') {
      const parsed = expenseCategorySchema.safeParse(body)
      if (!parsed.success) return fail(route, 400, 'VALIDATION', 'Check the highlighted fields', zodFields(parsed.error.issues))
      if (taken(parsed.data.name)) return fail(route, 409, 'NAME_TAKEN', 'A category with this name already exists', { name: 'A category with this name already exists' })
      const c = { id: `cat-${++state.seq}`, name: parsed.data.name, color: parsed.data.color }
      state.categories.push(c)
      return json(route, 201, categoryDto(state, c))
    }
    const c = state.categories.find((x) => x.id === parts[1])
    if (!c) return fail(route, 404, 'NOT_FOUND', 'Category not found')
    if (method === 'PATCH') {
      const parsed = expenseCategoryUpdateSchema.safeParse(body)
      if (!parsed.success) return fail(route, 400, 'VALIDATION', 'Check the highlighted fields', zodFields(parsed.error.issues))
      if (parsed.data.name && taken(parsed.data.name, c.id)) return fail(route, 409, 'NAME_TAKEN', 'A category with this name already exists', { name: 'A category with this name already exists' })
      Object.assign(c, Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined)))
      for (const e of state.expenses) if (e.category.id === c.id) e.category = { id: c.id, name: c.name, color: c.color }
      for (const r of state.recurring) if (r.category.id === c.id) r.category = { id: c.id, name: c.name, color: c.color }
      return json(route, 200, categoryDto(state, c))
    }
    if (method === 'DELETE') {
      const dto = categoryDto(state, c)
      if (dto.expenseCount || dto.recurringCount) return fail(route, 409, 'IN_USE', 'This category has expenses or recurring expenses')
      state.categories = state.categories.filter((x) => x.id !== c.id)
      return route.fulfill({ status: 204, body: '' })
    }
  }

  // Expenses
  if (parts[0] === 'expenses') {
    if (!can(role, 'expenses.view')) return forbidden()
    if (method !== 'GET' && !can(role, 'expenses.edit')) return forbidden()
    if (parts[1] === 'export.csv' && method === 'GET') {
      const rows = filterExpenses(state, url)
      const csv = [
        'Date,Title,Category,Amount (Rs),Payment method,Vendor,Note,Receipt',
        ...rows.map((e) => [e.date, e.title, e.category.name, e.amount / 100, e.paymentMethod, e.vendor, e.note, e.receipt?.url ?? null].map(csvCell).join(',')),
      ].join('\n')
      return route.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', body: csv })
    }
    if (parts.length === 1 && method === 'GET') {
      const all = filterExpenses(state, url)
      const page = Number(url.searchParams.get('page') ?? 1)
      const pageSize = Number(url.searchParams.get('pageSize') ?? 50)
      return json(route, 200, {
        items: all.slice((page - 1) * pageSize, page * pageSize),
        total: all.length,
        page,
        pageSize,
        totalAmount: all.reduce((s, e) => s + e.amount, 0),
      })
    }
    const save = (existing?: ExpenseDto) => {
      const parsed = expenseSchema.safeParse(body)
      if (!parsed.success) return fail(route, 400, 'VALIDATION', 'Check the highlighted fields', zodFields(parsed.error.issues))
      const v = parsed.data
      if (v.date > addDays(today(), 1)) return fail(route, 400, 'VALIDATION', 'Check the highlighted fields', { date: "Can't be in the future" })
      const c = state.categories.find((x) => x.id === v.categoryId)
      if (!c) return fail(route, 400, 'VALIDATION', 'Check the highlighted fields', { categoryId: 'That category no longer exists' })
      const now = new Date().toISOString()
      const receipt =
        v.receipt === undefined ? (existing?.receipt ?? null) : v.receipt === null ? null : { url: v.receipt.url, publicId: v.receipt.publicId ?? null }
      const row: ExpenseDto = {
        id: existing?.id ?? `exp-${++state.seq}`,
        title: v.title,
        amount: v.amount,
        date: v.date,
        paymentMethod: v.paymentMethod,
        vendor: v.vendor ?? null,
        note: v.note ?? null,
        receipt,
        category: { id: c.id, name: c.name, color: c.color },
        recurringId: existing?.recurringId ?? null,
        createdBy: existing?.createdBy ?? { id: state.user.id, name: state.user.name },
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
      if (existing) state.expenses = state.expenses.map((e) => (e.id === row.id ? row : e))
      else state.expenses.push(row)
      return json(route, existing ? 200 : 201, row)
    }
    if (parts.length === 1 && method === 'POST') return save()
    const e = state.expenses.find((x) => x.id === parts[1])
    if (!e) return fail(route, 404, 'NOT_FOUND', 'Expense not found')
    if (method === 'GET') return json(route, 200, e)
    if (method === 'PATCH') return save(e)
    if (method === 'DELETE') {
      state.expenses = state.expenses.filter((x) => x.id !== e.id)
      return route.fulfill({ status: 204, body: '' })
    }
  }

  // Recurring expenses
  if (parts[0] === 'recurring-expenses') {
    if (!can(role, 'expenses.view')) return forbidden()
    if (method !== 'GET' && !can(role, 'expenses.edit')) return forbidden()
    if (parts.length === 1 && method === 'GET') return json(route, 200, { items: state.recurring.map(recurringDto) })
    if (parts[1] === 'run' && method === 'POST') {
      const t = today()
      const month = t.slice(0, 7)
      const created: { recurringId: string; expenseId: string; title: string; amount: number; date: string }[] = []
      for (const r of state.recurring) {
        const due = `${month}-${String(Math.min(r.dayOfMonth, daysIn(month))).padStart(2, '0')}`
        if (!r.active || t < due || (r.lastRunOn && r.lastRunOn >= `${month}-01`)) continue
        const id = `exp-${++state.seq}`
        const now = new Date().toISOString()
        state.expenses.push({ id, title: r.title, amount: r.amount, date: due, paymentMethod: r.paymentMethod, vendor: null, note: 'Added automatically', receipt: null, category: r.category, recurringId: r.id, createdBy: null, createdAt: now, updatedAt: now })
        r.lastRunOn = t
        r.lastAddedOn = due
        created.push({ recurringId: r.id, expenseId: id, title: r.title, amount: r.amount, date: due })
      }
      return json(route, 200, { created })
    }
    if (parts.length === 1 && method === 'POST') {
      const parsed = recurringExpenseSchema.safeParse(body)
      if (!parsed.success) return fail(route, 400, 'VALIDATION', 'Check the highlighted fields', zodFields(parsed.error.issues))
      const v = parsed.data
      const c = state.categories.find((x) => x.id === v.categoryId)
      if (!c) return fail(route, 400, 'VALIDATION', 'Check the highlighted fields', { categoryId: 'That category no longer exists' })
      const t = today()
      const due = `${t.slice(0, 7)}-${String(Math.min(v.dayOfMonth, daysIn(t.slice(0, 7)))).padStart(2, '0')}`
      const row = {
        id: `rec-${++state.seq}`,
        title: v.title,
        amount: v.amount,
        dayOfMonth: v.dayOfMonth,
        paymentMethod: v.paymentMethod,
        active: v.active,
        category: { id: c.id, name: c.name, color: c.color },
        // Not back-filled for this month when created after its day
        lastRunOn: t >= due ? t : null,
        lastAddedOn: null,
        createdAt: new Date().toISOString(),
      }
      state.recurring.push(row)
      return json(route, 201, recurringDto(row))
    }
    const r = state.recurring.find((x) => x.id === parts[1])
    if (!r) return fail(route, 404, 'NOT_FOUND', 'Recurring expense not found')
    if (method === 'PATCH') {
      const parsed = recurringExpenseUpdateSchema.safeParse(body)
      if (!parsed.success) return fail(route, 400, 'VALIDATION', 'Check the highlighted fields', zodFields(parsed.error.issues))
      const { categoryId, ...rest } = parsed.data
      Object.assign(r, Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)))
      if (categoryId) {
        const c = state.categories.find((x) => x.id === categoryId)
        if (!c) return fail(route, 400, 'VALIDATION', 'Check the highlighted fields', { categoryId: 'That category no longer exists' })
        r.category = { id: c.id, name: c.name, color: c.color }
      }
      return json(route, 200, recurringDto(r))
    }
    if (method === 'DELETE') {
      state.recurring = state.recurring.filter((x) => x.id !== r.id)
      for (const e of state.expenses) if (e.recurringId === r.id) e.recurringId = null
      return route.fulfill({ status: 204, body: '' })
    }
  }

  return fail(route, 404, 'NOT_FOUND', `No mock for ${method} ${path}`)
}

/** The request a spec is waiting for, by method and path prefix. */
export const lastCall = (api: FinanceMockApi, method: string, prefix: string) =>
  [...api.calls].reverse().find((c) => c.method === method && c.path.startsWith(prefix))

/** MoneyField swaps "150,000" for "150000" on focus; click first so fill() replaces the whole value. */
export async function fillMoney(field: import('@playwright/test').Locator, rupees: string) {
  await field.click()
  await field.fill(rupees)
}

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(0)
}
