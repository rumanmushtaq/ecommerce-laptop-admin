import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { createFinanceState, mockFinanceApi } from './finance-helpers'
import { PHONE } from './returns-helpers'

/**
 * Review screenshots of the overview dashboard, expenses and the P&L (mocked data). Off by default:
 * E2E_SCREENSHOTS=<dir> npx playwright test e2e/money-screens
 */
const OUT = process.env.E2E_SCREENSHOTS

async function shot(page: Page, name: string, fullPage = false) {
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(OUT!, name), fullPage })
}

for (const [label, viewport] of [
  ['1440', { width: 1440, height: 900 }],
  ['390', PHONE],
] as const) {
  test.describe(`screenshots ${label}`, () => {
    test.skip(!OUT, 'set E2E_SCREENSHOTS=<dir> to write review screenshots')
    test.use({ viewport })

    test('dashboard, expenses, recurring and P&L', async ({ page }) => {
      await mockFinanceApi(page, createFinanceState('OWNER'))
      await page.goto('/')
      await expect(page.getByTestId('stat-revenue')).toBeVisible()
      await page.getByRole('region', { name: 'Sales by day' }).getByTestId('chart-hit').nth(20).hover()
      await shot(page, `dashboard-${label}.png`, true)

      await page.goto('/expenses')
      await expect(page.getByTestId('expense-count')).toHaveText('60')
      await shot(page, `expenses-${label}.png`)
      await page.getByRole('row', { name: 'Edit Shop rent', exact: true }).click()
      await expect(page.getByRole('dialog', { name: 'Edit expense' })).toBeVisible()
      await shot(page, `expense-drawer-${label}.png`)

      await page.goto('/expenses/categories')
      await page.getByRole('button', { name: 'Add category' }).click()
      await shot(page, `expense-category-${label}.png`)

      await page.goto('/expenses/recurring')
      await expect(page.getByRole('table', { name: 'Recurring expenses' })).toBeVisible()
      await shot(page, `recurring-${label}.png`)

      await page.goto('/reports')
      await expect(page.getByTestId('totals-row')).toBeVisible()
      await page.getByRole('region', { name: 'Revenue and net profit' }).getByTestId('chart-hit').nth(2).hover()
      await shot(page, `reports-${label}.png`, true)
    })
  })
}
