import { expect, test, type Page } from '@playwright/test'
import { db, disconnectDb } from './db'
import { USERS } from './fixtures'
import { CSRF, signIn } from './helpers'
import { realApiBlocker, seedCatalog, type SeededCatalog } from './inventory-helpers'

/**
 * /inventory against the real API (noctis-api/dist on noctis_test). Skips itself, with the reason, until the
 * backend has the phase 2 inventory routes and tables. UI-only behaviour is covered in inventory.spec.ts.
 */

let catalog: SeededCatalog | undefined
let blocker: string | null = null

test.beforeAll(async () => {
  blocker = await realApiBlocker(['/inventory/adjust'], ['Variant', 'StockMovement'])
  if (blocker) return
  catalog = await seedCatalog(
    [
      { suffix: 'A', name: '16GB / 512GB', stock: 10, lowStockAt: 3, costPrice: 180_000_00 },
      { suffix: 'B', name: '32GB / 1TB', stock: 2, lowStockAt: 3 },
    ],
    'Inventory',
  )
})

test.afterAll(async () => {
  await catalog?.cleanup()
  await disconnectDb()
})

test.beforeEach(() => {
  test.skip(Boolean(blocker), blocker ?? '')
})

const v = (i: number) => catalog!.variants[i]!
const row = (page: Page, sku: string) => page.getByRole('table', { name: 'Inventory' }).getByRole('row').filter({ hasText: sku })

async function openFiltered(page: Page) {
  await page.goto(`/inventory?q=${encodeURIComponent(catalog!.run)}`)
  await expect(row(page, v(0).sku)).toBeVisible()
}

async function adjust(page: Page, sku: string, qty: string, reason: string) {
  await page.getByRole('button', { name: `Adjust stock for ${sku}` }).click()
  const dialog = page.getByRole('dialog', { name: 'Adjust stock' })
  await dialog.getByLabel('Quantity change').fill(qty)
  await dialog.getByLabel('Reason').fill(reason)
  await dialog.getByRole('button', { name: 'Save adjustment' }).click()
  return dialog
}

test.describe('inventory (real API)', () => {
  test('OWNER: adjust +5 then −2 updates the stock, the database and the history', async ({ page }) => {
    await signIn(page, USERS.owner)
    await openFiltered(page)
    await expect(row(page, v(0).sku)).toContainText('Rs 180,000')

    await expect(await adjust(page, v(0).sku, '5', 'E2E found a box')).toBeHidden()
    await expect(row(page, v(0).sku).locator('[data-stock-state]')).toContainText('15')
    await expect(await adjust(page, v(0).sku, '-2', 'E2E two damaged')).toBeHidden()
    await expect(row(page, v(0).sku).locator('[data-stock-state]')).toContainText('13')

    const stored = await db().variant.findUniqueOrThrow({ where: { id: v(0).id } })
    expect(stored.stock).toBe(13)

    await page.getByRole('button', { name: `History for ${v(0).sku}` }).click()
    const panel = page.getByRole('dialog', { name: 'Stock history' })
    const moves = panel.getByTestId('movement')
    await expect(moves).toHaveCount(2)
    await expect(moves.nth(0)).toContainText('−2')
    await expect(moves.nth(0)).toContainText('balance 13')
    await expect(moves.nth(0)).toContainText('E2E two damaged')
    await expect(moves.nth(0)).toContainText(USERS.owner.name)
    await expect(moves.nth(1)).toContainText('+5')
    await expect(moves.nth(1)).toContainText('balance 15')
  })

  test('OWNER: removing more than is in stock → NEGATIVE_STOCK on the quantity field, stock unchanged', async ({ page }) => {
    await signIn(page, USERS.owner)
    await openFiltered(page)
    const dialog = await adjust(page, v(1).sku, '-50', 'E2E too many')
    await expect(dialog.getByLabel('Quantity change')).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByRole('alert').first()).toBeVisible()
    const stored = await db().variant.findUniqueOrThrow({ where: { id: v(1).id } })
    expect(stored.stock).toBe(2)
  })

  test('low-stock filter in the URL is applied by the API', async ({ page }) => {
    await signIn(page, USERS.owner)
    await page.goto(`/inventory?q=${encodeURIComponent(catalog!.run)}&low=1`)
    await expect(row(page, v(1).sku)).toBeVisible()
    await expect(row(page, v(0).sku)).toHaveCount(0)
  })

  test('MANAGER: can adjust but sees no cost (column hidden, API leaves costPrice out)', async ({ page }) => {
    await signIn(page, USERS.manager)
    await openFiltered(page)
    await expect(page.getByRole('columnheader', { name: 'Cost' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: `Adjust stock for ${v(0).sku}` })).toBeVisible()
    const res = await page.request.get(`/api/inventory?q=${encodeURIComponent(catalog!.run)}`)
    const body = (await res.json()) as { items: Record<string, unknown>[] }
    expect(body.items.length).toBeGreaterThan(0)
    expect(body.items.every((r) => !('costPrice' in r))).toBe(true)
  })

  test('ACCOUNTANT: no Adjust buttons, and the API refuses an adjustment', async ({ page }) => {
    await signIn(page, USERS.accountant)
    await openFiltered(page)
    await expect(page.getByRole('button', { name: /^Adjust stock/ })).toHaveCount(0)
    const res = await page.request.post('/api/inventory/adjust', {
      headers: CSRF,
      data: { variantId: v(0).id, quantity: 1, note: 'not allowed' },
    })
    expect(res.status()).toBe(403)
  })

  test('STAFF: read-only inventory, no Suppliers or Purchase orders in the menu', async ({ page }) => {
    await signIn(page, USERS.staff)
    await openFiltered(page)
    await expect(page.getByRole('button', { name: /^Adjust stock/ })).toHaveCount(0)
    await expect(page.getByRole('columnheader', { name: 'Cost' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Suppliers' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Purchase orders' })).toHaveCount(0)
    await page.goto('/purchase-orders')
    await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
  })
})
