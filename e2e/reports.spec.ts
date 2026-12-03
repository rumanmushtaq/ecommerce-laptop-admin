import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import { addMonths, buildProfit, createFinanceState, expectNoHorizontalScroll, lastCall, mockFinanceApi, monthName, rs, thisMonth, type FinanceState } from './finance-helpers'
import { PHONE } from './returns-helpers'

/** Profit & loss report (GET /reports/profit, profit.csv) against the in-memory API in finance-helpers.ts. */

const table = (page: Page) => page.getByRole('table', { name: 'Profit and loss by month' })
const monthRow = (page: Page, month: string) => table(page).locator(`tr[data-month="${month}"]`)
const totals = (page: Page) => page.getByTestId('totals-row')

async function open(page: Page, state: FinanceState, path = '/reports') {
  const api = await mockFinanceApi(page, state)
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: 'Profit & loss' })).toBeVisible()
  return api
}

test.describe('profit & loss (mocked API)', () => {
  for (const role of ['OWNER', 'ACCOUNTANT'] as const) {
    test(`${role.toLowerCase()}: 12 months newest first, totals row, cards, chart and category breakdown`, async ({ page }) => {
      const state = createFinanceState(role)
      const api = await open(page, state)
      const to = thisMonth()
      const report = buildProfit(to, 12)
      expect(lastCall(api, 'GET', '/reports/profit')?.path).toBe(`/reports/profit?to=${to}&months=12`)

      await expect(table(page).locator('tbody tr')).toHaveCount(12)
      await expect(table(page).locator('tbody tr').first()).toHaveAttribute('data-month', to)
      await expect(table(page).locator('tbody tr').last()).toHaveAttribute('data-month', addMonths(to, -11))
      const last = report.months.at(-1)!
      await expect(monthRow(page, to)).toContainText(monthName(to))
      await expect(monthRow(page, to)).toContainText(rs(last.revenue))
      await expect(monthRow(page, to)).toContainText(rs(last.netProfit))
      await expect(totals(page)).toContainText('Total')
      await expect(totals(page)).toContainText(rs(report.totals.revenue))
      await expect(totals(page)).toContainText(rs(report.totals.expenses))
      await expect(totals(page)).toContainText(rs(report.totals.netProfit))
      await expect(totals(page)).toContainText(String(report.totals.deliveredOrders))

      // The loss month shows a minus in red
      const loss = report.months[2]!
      expect(loss.netProfit).toBeLessThan(0)
      await expect(monthRow(page, loss.month).locator('.text-plasma')).toHaveText(rs(loss.netProfit))

      await expect(page.getByTestId('net-profit')).toHaveText(rs(report.totals.netProfit))
      const chart = page.getByRole('region', { name: 'Revenue and net profit' })
      await expect(chart.getByRole('list', { name: 'Legend' })).toContainText('Revenue')
      await expect(chart.getByRole('list', { name: 'Legend' })).toContainText('Net profit')
      await expect(chart.getByTestId('chart-hit')).toHaveCount(12)
      await chart.getByTestId('chart-hit').nth(2).hover()
      await expect(page.getByRole('tooltip')).toContainText(monthName(loss.month))
      await expect(page.getByRole('tooltip')).toContainText(rs(loss.netProfit))

      const shares = page.getByTestId('category-share')
      await expect(shares).toHaveCount(5)
      await expect(shares.first()).toContainText('Salaries')
      await expect(shares.first()).toContainText('42%')
    })
  }

  test('month picker: earlier months go to the API and the URL; the future is blocked', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await open(page, state)
    const now = thisMonth()
    await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled()
    await expect(page.getByLabel('Up to')).toHaveAttribute('max', now)

    await page.getByRole('button', { name: 'Previous month' }).click()
    const prev = addMonths(now, -1)
    await expect(page).toHaveURL(`/reports?to=${prev}`)
    await expect(table(page).locator('tbody tr').first()).toHaveAttribute('data-month', prev)
    expect(lastCall(api, 'GET', '/reports/profit')?.path).toBe(`/reports/profit?to=${prev}&months=12`)

    const june = `${Number(now.slice(0, 4)) - 1}-06`
    await page.getByLabel('Up to').fill(june)
    await expect(page).toHaveURL(`/reports?to=${june}`)
    await expect(page.getByText(`${monthName(addMonths(june, -11))} – ${monthName(june)}`)).toBeVisible()
    await page.reload()
    await expect(page.getByLabel('Up to')).toHaveValue(june)

    await page.getByRole('button', { name: 'This month' }).click()
    await expect(page).toHaveURL('/reports')
  })

  test('edge: a future or junk ?to falls back to this month', async ({ page }) => {
    const now = thisMonth()
    const api = await open(page, createFinanceState('OWNER'), `/reports?to=${addMonths(now, 3)}`)
    await expect(table(page).locator('tbody tr').first()).toHaveAttribute('data-month', now)
    await page.goto('/reports?to=2026-13')
    await expect(table(page).locator('tbody tr').first()).toHaveAttribute('data-month', now)
    expect(api.calls.filter((c) => c.path.startsWith('/reports/profit')).every((c) => c.path.includes(`to=${now}`))).toBe(true)
  })

  test('CSV download for the chosen months', async ({ page }) => {
    const state = createFinanceState('ACCOUNTANT')
    const prev = addMonths(thisMonth(), -1)
    const api = await open(page, state, `/reports?to=${prev}`)
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download CSV' }).click()
    const file = await download
    expect(file.suggestedFilename()).toBe(`profit-and-loss-${prev}.csv`)
    expect(lastCall(api, 'GET', '/reports/profit.csv')?.path).toBe(`/reports/profit.csv?to=${prev}&months=12`)
    const lines = fs.readFileSync((await file.path())!, 'utf8').trim().split('\n')
    expect(lines).toHaveLength(14) // header + 12 months + total
    expect(lines.at(-1)).toMatch(/^Total,/)
  })

  test('empty: a store with no sales or expenses shows zeros, not errors', async ({ page }) => {
    const state = createFinanceState('OWNER')
    state.profit = (to, months) => buildProfit(to, months, true)
    await open(page, state)
    await expect(table(page).locator('tbody tr')).toHaveCount(12)
    await expect(totals(page)).toContainText('Rs 0')
    await expect(page.getByText('No expenses in these months.')).toBeVisible()
    await expect(page.getByTestId('net-profit')).toHaveText('Rs 0')
  })

  test('negative: the report failing shows a retry', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await mockFinanceApi(page, state)
    let fail = true
    api.override((req, route) => {
      if (!fail || !req.url().includes('/api/reports/profit')) return false
      void route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, code: 'INTERNAL', message: 'Report timed out.' }) })
      return true
    })
    await page.goto('/reports')
    await expect(page.getByRole('alert').filter({ hasText: 'Report timed out.' })).toBeVisible()
    fail = false
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(table(page).locator('tbody tr')).toHaveCount(12)
  })

  for (const role of ['MANAGER', 'STAFF'] as const) {
    test(`${role.toLowerCase()} gets the forbidden page and no report request`, async ({ page }) => {
      const api = await mockFinanceApi(page, createFinanceState(role))
      await page.goto('/reports')
      await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
      expect(api.calls.some((c) => c.path.startsWith('/reports/profit'))).toBe(false)
    })
  }

  test('phone width: the table scrolls inside its card, not the page', async ({ page }) => {
    await page.setViewportSize(PHONE)
    await open(page, createFinanceState('OWNER'))
    await expect(table(page)).toBeVisible()
    await expectNoHorizontalScroll(page)
  })
})
