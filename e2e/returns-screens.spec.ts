import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { createReturnsState, mockReturnsApi, PHONE, returnByNumber } from './returns-helpers'

/**
 * Review screenshots of the returns and customers pages (mocked data). Off by default:
 * E2E_SCREENSHOTS=<dir> npx playwright test e2e/returns-screens
 */
const OUT = process.env.E2E_SCREENSHOTS

async function shot(page: Page, name: string) {
  await page.waitForTimeout(250)
  await page.screenshot({ path: path.join(OUT!, name), fullPage: false })
}

for (const [label, viewport] of [
  ['1440', { width: 1440, height: 900 }],
  ['390', PHONE],
] as const) {
  test.describe(`screenshots ${label}`, () => {
    test.skip(!OUT, 'set E2E_SCREENSHOTS=<dir> to write review screenshots')
    test.use({ viewport })

    test('returns list, detail and receive step', async ({ page }) => {
      const state = createReturnsState('OWNER')
      await mockReturnsApi(page, state)
      await page.goto('/returns?status=all')
      await expect(page.getByRole('row', { name: 'Open return for NX-10042' })).toBeVisible()
      await shot(page, `returns-${label}.png`)

      // Receive step: the first return approved, one item marked damaged
      const ret = returnByNumber(state, 'NX-10042')
      ret.status = 'APPROVED'
      await page.goto(`/returns/${ret.id}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByTestId('timeline-step').first()).toBeVisible()
      await shot(page, `return-detail-${label}.png`)
      await page.getByRole('button', { name: 'Mark as received' }).click()
      const dialog = page.getByRole('dialog', { name: 'Receive the returned items' })
      await dialog.getByRole('switch', { name: 'Put back in stock: Vega 27 Display' }).click()
      await shot(page, `return-receive-${label}.png`)
    })

    test('customers list and detail', async ({ page }) => {
      await mockReturnsApi(page, createReturnsState('OWNER'))
      await page.goto('/customers')
      await expect(page.getByRole('row', { name: 'Open Sara Ahmed' })).toBeVisible()
      await shot(page, `customers-${label}.png`)
      await page.goto('/customers/cus-sara')
      await expect(page.getByTestId('stat-orders')).toBeVisible()
      await shot(page, `customer-detail-${label}.png`)
    })
  })
}
