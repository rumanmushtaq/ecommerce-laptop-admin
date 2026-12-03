import { expect, test, type Page } from '@playwright/test'
import { createFinanceState, expectNoHorizontalScroll, lastCall, mockFinanceApi, rs, type FinanceState } from './finance-helpers'
import { PHONE } from './returns-helpers'

/**
 * Overview dashboard (GET /reports/dashboard) and phase 5 navigation against the in-memory API in
 * finance-helpers.ts. Who sees what: OWNER everything, ACCOUNTANT profit + expenses, MANAGER neither, STAFF no dashboard.
 */

const stat = (page: Page, id: string) => page.getByTestId(`stat-${id}`)
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' })

async function openOverview(page: Page, state: FinanceState, path = '/') {
  const api = await mockFinanceApi(page, state)
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(state.user.name.split(' ')[0]!)
  return api
}

test.describe('overview dashboard (mocked API)', () => {
  test('owner: stats with % change, profit and expenses cards, chart, lists and links', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await openOverview(page, state)
    const stats = state.dashboard(30)

    // Hero keeps the name, role and email
    await expect(page.getByRole('main').getByText('Owner', { exact: true })).toBeVisible()
    await expect(page.getByRole('main').getByText('owner@noctis.test')).toBeVisible()

    await expect(page.getByRole('radio', { name: '30 days' })).toHaveAttribute('aria-checked', 'true')
    expect(lastCall(api, 'GET', '/reports/dashboard')?.path).toBe('/reports/dashboard?days=30')

    await expect(stat(page, 'revenue')).toContainText(rs(stats.revenue))
    await expect(stat(page, 'revenue').getByTestId('change')).toHaveAttribute('data-direction', 'up')
    await expect(stat(page, 'revenue').getByTestId('change')).toContainText('+25%')
    await expect(stat(page, 'revenue').getByTestId('change')).toContainText('vs previous 30 days')
    await expect(stat(page, 'orders')).toContainText(String(stats.orderCount))
    await expect(stat(page, 'orders').getByTestId('change')).toHaveAttribute('data-direction', 'down')
    await expect(stat(page, 'aov')).toContainText(rs(stats.averageOrderValue))
    await expect(stat(page, 'today')).toContainText(rs(stats.revenueToday))
    await expect(stat(page, 'to-ship')).toContainText('7')
    await expect(stat(page, 'to-ship')).toHaveAttribute('href', '/orders?status=PENDING')
    await expect(stat(page, 'returns')).toContainText('2')
    await expect(stat(page, 'gross-profit')).toContainText(rs(stats.grossProfit!))
    await expect(stat(page, 'expenses')).toContainText(rs(stats.expenses!))
    await expect(stat(page, 'expenses')).toHaveAttribute('href', '/expenses')

    // Sales chart: one hit area per day, tooltip on hover; the numbers are also in a table for screen readers
    const chart = page.getByRole('region', { name: 'Sales by day' })
    await expect(chart.getByRole('img', { name: /Revenue per day over the last 30 days/ })).toBeVisible()
    await expect(chart.getByTestId('chart-hit')).toHaveCount(30)
    await chart.getByTestId('chart-hit').last().hover()
    await expect(page.getByRole('tooltip')).toContainText(rs(stats.salesByDay.at(-1)!.revenue))
    await expect(chart.getByRole('table', { name: 'Sales by day' }).getByRole('row')).toHaveCount(31)

    // Top products, recent orders and low stock link to their pages
    await expect(page.getByTestId('top-product')).toHaveCount(3)
    await expect(page.getByTestId('top-product').first()).toContainText('Aura 14')
    await expect(page.getByTestId('top-product').first()).toContainText('18 sold')
    await expect(page.getByTestId('top-product').first().getByRole('link')).toHaveAttribute('href', '/products/prod-aura')
    const recent = page.getByRole('region', { name: 'Recent orders' })
    await expect(recent.getByRole('link', { name: 'Order NX-10071, Sara Ahmed' })).toHaveAttribute('href', '/orders/ord-10071')
    await expect(recent.locator('[data-status="SHIPPED"]')).toBeVisible()
    const low = page.getByTestId('low-stock-item')
    await expect(low).toHaveCount(2)
    await expect(low.first()).toContainText('Titan Tower')
    await expect(low.first().getByRole('link')).toHaveAttribute('href', '/inventory?q=NX-TITAN-RTX-4080')
    await expect(low.first().locator('[data-stock-state="out"]')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Low stock' }).getByRole('link', { name: 'Inventory' })).toHaveAttribute('href', '/inventory?low=1')

    await recent.getByRole('link', { name: 'Order NX-10070, Bilal Khan' }).click()
    await expect(page).toHaveURL('/orders/ord-10070')
  })

  test('range switch: 7 and 90 days are asked for, kept in the URL and on reload', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await openOverview(page, state)
    await page.getByRole('radio', { name: '7 days' }).click()
    await expect(page).toHaveURL('/?days=7')
    await expect(page.getByRole('radio', { name: '7 days' })).toHaveAttribute('aria-checked', 'true')
    await expect(stat(page, 'revenue')).toContainText(rs(state.dashboard(7).revenue))
    await expect(stat(page, 'revenue').getByTestId('change')).toContainText('vs previous 7 days')
    await expect(page.getByRole('region', { name: 'Sales by day' }).getByTestId('chart-hit')).toHaveCount(7)
    expect(lastCall(api, 'GET', '/reports/dashboard')?.path).toBe('/reports/dashboard?days=7')

    await page.getByRole('radio', { name: '90 days' }).click()
    await expect(page).toHaveURL('/?days=90')
    await expect(page.getByRole('region', { name: 'Sales by day' }).getByTestId('chart-hit')).toHaveCount(90)
    await page.reload()
    await expect(page.getByRole('radio', { name: '90 days' })).toHaveAttribute('aria-checked', 'true')

    // Back to the default drops the parameter
    await page.getByRole('radio', { name: '30 days' }).click()
    await expect(page).toHaveURL('/')
  })

  test('edge: an unknown ?days falls back to 30 days', async ({ page }) => {
    const api = await openOverview(page, createFinanceState('OWNER'), '/?days=13')
    await expect(page.getByRole('radio', { name: '30 days' })).toHaveAttribute('aria-checked', 'true')
    await expect(stat(page, 'revenue')).toBeVisible()
    expect(api.calls.filter((c) => c.path.startsWith('/reports/dashboard')).every((c) => c.path.endsWith('days=30'))).toBe(true)
  })

  test('accountant sees profit and expenses cards, Expenses and Reports in the nav', async ({ page }) => {
    const state = createFinanceState('ACCOUNTANT')
    await openOverview(page, state)
    await expect(stat(page, 'gross-profit')).toBeVisible()
    await expect(stat(page, 'expenses')).toBeVisible()
    await expect(nav(page).getByRole('link', { name: 'Expenses' })).toHaveAttribute('href', '/expenses')
    await expect(nav(page).getByRole('link', { name: 'Reports' })).toHaveAttribute('href', '/reports')
    // Discounts and Content are for owners and managers
    await expect(nav(page).getByText('Discounts', { exact: true })).toHaveCount(0)
    await expect(nav(page).getByText('Content', { exact: true })).toHaveCount(0)
  })

  test('manager sees the dashboard without profit or expenses; Discounts and Content are live links', async ({ page }) => {
    const state = createFinanceState('MANAGER')
    await openOverview(page, state)
    await expect(stat(page, 'revenue')).toContainText(rs(state.dashboard(30).revenue))
    await expect(stat(page, 'gross-profit')).toHaveCount(0)
    await expect(stat(page, 'expenses')).toHaveCount(0)
    await expect(nav(page).getByText('Expenses', { exact: true })).toHaveCount(0)
    await expect(nav(page).getByText('Reports', { exact: true })).toHaveCount(0)
    await expect(nav(page).getByRole('link', { name: 'Discounts' })).toHaveAttribute('href', '/discounts')
    await expect(nav(page).getByRole('link', { name: 'Content' })).toHaveAttribute('href', '/content')
    // Nothing is "Soon" any more
    await expect(nav(page).getByText('Soon')).toHaveCount(0)

    for (const path of ['/expenses', '/expenses/categories', '/expenses/recurring', '/reports']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
    }
  })

  test('staff keeps the simple start page and never asks for the dashboard', async ({ page }) => {
    const state = createFinanceState('STAFF')
    const api = await openOverview(page, state)
    await expect(page.getByRole('heading', { name: 'Open now' })).toBeVisible()
    await expect(page.getByRole('main').getByRole('link', { name: /Orders/ })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Coming soon' })).toHaveCount(0)
    await expect(page.getByRole('radiogroup', { name: 'Date range' })).toHaveCount(0)
    expect(api.calls.some((c) => c.path.startsWith('/reports/'))).toBe(false)
    for (const path of ['/expenses', '/reports']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
    }
  })

  test('empty store: no sales, nothing low, nothing before', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const base = state.dashboard
    state.dashboard = (days) => ({
      ...base(days),
      revenue: 0,
      previousRevenue: 0,
      orderCount: 0,
      previousOrderCount: 0,
      averageOrderValue: 0,
      ordersToday: 0,
      revenueToday: 0,
      toShip: 0,
      openReturns: 0,
      salesByDay: base(days).salesByDay.map((d) => ({ ...d, revenue: 0, orders: 0 })),
      topProducts: [],
      lowStock: [],
      recentOrders: [],
      grossProfit: 0,
      expenses: 0,
    })
    await openOverview(page, state)
    await expect(stat(page, 'revenue')).toContainText('Rs 0')
    await expect(stat(page, 'revenue').getByTestId('change')).toHaveAttribute('data-direction', 'flat')
    await expect(page.getByText('No sales in the last 30 days')).toBeVisible()
    await expect(page.getByText('Nothing sold in this range yet.')).toBeVisible()
    await expect(page.getByText('No orders yet.')).toBeVisible()
    await expect(page.getByText('Everything is well stocked.')).toBeVisible()
  })

  test('edge: sales after a quiet window show "New", not a division by zero', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const base = state.dashboard
    state.dashboard = (days) => ({ ...base(days), previousRevenue: 0, previousOrderCount: 0 })
    await openOverview(page, state)
    await expect(stat(page, 'revenue').getByTestId('change')).toHaveAttribute('data-direction', 'new')
    await expect(stat(page, 'revenue')).not.toContainText('Infinity')
  })

  test('negative: the dashboard failing shows a retry, the greeting stays', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await mockFinanceApi(page, state)
    let fail = true
    api.override((req, route) => {
      if (!fail || !req.url().includes('/api/reports/dashboard')) return false
      void route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, code: 'INTERNAL', message: 'The server had a problem.' }) })
      return true
    })
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Ayesha')
    await expect(page.getByRole('alert').filter({ hasText: 'The server had a problem.' })).toBeVisible()
    fail = false
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(stat(page, 'revenue')).toContainText(rs(state.dashboard(30).revenue))
  })

  test('phone width: no sideways scroll', async ({ page }) => {
    await page.setViewportSize(PHONE)
    await openOverview(page, createFinanceState('OWNER'))
    await expect(stat(page, 'revenue')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Sales by day' })).toBeVisible()
    await expectNoHorizontalScroll(page)
  })
})
