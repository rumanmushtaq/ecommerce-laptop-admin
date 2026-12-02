import { expect, test, type Locator, type Page } from '@playwright/test'
import { db, disconnectDb } from './db'
import { USERS } from './fixtures'
import { CSRF, signIn } from './helpers'
import { realApiBlocker, seedCatalog, type SeededCatalog } from './inventory-helpers'

/**
 * Suppliers and purchase orders against the real API (noctis-api/dist on noctis_test). Skips itself, with
 * the reason, until the backend has the phase 2 purchasing routes. UI-only cases are in purchasing.spec.ts.
 */

let catalog: SeededCatalog | undefined
let blocker: string | null = null

test.beforeAll(async () => {
  blocker = await realApiBlocker(['/suppliers', '/purchase-orders', '/inventory/adjust'], ['Supplier', 'PurchaseOrder', 'Variant'])
  if (blocker) return
  catalog = await seedCatalog(
    [
      { suffix: 'P1', name: '16GB / 512GB', stock: 4, costPrice: 150_000_00 },
      { suffix: 'P2', name: '32GB / 1TB', stock: 0, costPrice: 200_000_00 },
    ],
    'Purchasing',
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
const supplierName = (label: string) => `E2E ${catalog!.run} ${label}`
const item = (page: Page, n: number) => page.getByRole('group', { name: `Item ${n}` })

async function createSupplierViaApi(page: Page, label: string): Promise<string> {
  const res = await page.request.post('/api/suppliers', { headers: CSRF, data: { name: supplierName(label) } })
  expect(res.status()).toBe(201)
  return ((await res.json()) as { id: string }).id
}

async function fillMoney(field: Locator, rupees: string) {
  await field.click()
  await field.fill(rupees)
}

async function fillItem(page: Page, n: number, sku: string, qty: string, rupees: string) {
  const row = item(page, n)
  await row.getByRole('combobox', { name: 'Product' }).fill(sku)
  await row.getByRole('option').filter({ hasText: sku }).click()
  await row.getByLabel('Quantity').fill(qty)
  await fillMoney(row.getByLabel('Unit cost'), rupees)
}

test.describe('suppliers (real API)', () => {
  test('OWNER: add, edit, delete; a supplier with purchase orders gets IN_USE', async ({ page }) => {
    await signIn(page, USERS.owner)
    await page.goto(`/suppliers?q=${encodeURIComponent(catalog!.run)}`)

    await page.getByRole('button', { name: 'Add supplier' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add supplier' })
    await dialog.getByLabel('Supplier name').fill(supplierName('Wholesale'))
    await dialog.getByLabel('Email').fill('Sales@E2E.test')
    await dialog.getByRole('button', { name: 'Add supplier' }).click()
    await expect(dialog).toBeHidden()
    const row = page.getByRole('row').filter({ hasText: supplierName('Wholesale') })
    await expect(row).toContainText('sales@e2e.test')

    await page.getByRole('button', { name: `Edit ${supplierName('Wholesale')}` }).click()
    const edit = page.getByRole('dialog', { name: `Edit ${supplierName('Wholesale')}` })
    await edit.getByLabel('Phone').fill('0300-0000000')
    await edit.getByLabel('Email').fill('')
    await edit.getByRole('button', { name: 'Save changes' }).click()
    await expect(edit).toBeHidden()
    await expect(row).toContainText('0300-0000000')
    const stored = await db().supplier.findFirstOrThrow({ where: { name: supplierName('Wholesale') } })
    expect(stored.phone).toBe('0300-0000000')
    expect(stored.email, 'clearing a field empties it').toBeNull()

    await page.getByRole('button', { name: `Delete ${supplierName('Wholesale')}` }).click()
    await page.getByRole('dialog', { name: 'Delete supplier?' }).getByRole('button', { name: 'Delete supplier' }).click()
    await expect(row).toHaveCount(0)

    // In use
    const usedId = await createSupplierViaApi(page, 'Used')
    const po = await page.request.post('/api/purchase-orders', {
      headers: CSRF,
      data: { supplierId: usedId, items: [{ variantId: v(0).id, quantity: 1, unitCost: 100_00 }] },
    })
    expect(po.status()).toBe(201)
    await page.reload()
    await page.getByRole('button', { name: `Delete ${supplierName('Used')}` }).click()
    const del = page.getByRole('dialog', { name: 'Delete supplier?' })
    await del.getByRole('button', { name: 'Delete supplier' }).click()
    await expect(del.getByRole('alert')).toContainText("has purchase orders, so it can't be deleted")
  })
})

test.describe('purchase orders (real API)', () => {
  test('OWNER: create with 2 items → order → receive: totals, stock up, read-only, no second receive or edit', async ({ page }) => {
    await signIn(page, USERS.owner)
    await createSupplierViaApi(page, 'Galaxy')
    await page.goto('/purchase-orders/new')
    await page.getByLabel('Supplier').selectOption({ label: supplierName('Galaxy') })
    await fillItem(page, 1, v(0).sku, '5', '150000')
    await page.getByRole('button', { name: 'Add item' }).click()
    await fillItem(page, 2, v(1).sku, '3', '200000')
    await expect(page.getByRole('status', { name: 'Order total' })).toHaveText('Rs 1,350,000')
    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page).toHaveURL(/\/purchase-orders\/(?!new)[^/]+$/)
    const id = page.url().split('/').pop()!
    await expect(page.locator('[data-status="DRAFT"]')).toBeVisible()

    // Duplicate variant: refused by the API too
    const dup = await page.request.patch(`/api/purchase-orders/${id}`, {
      headers: CSRF,
      data: {
        supplierId: (await db().purchaseOrder.findUniqueOrThrow({ where: { id } })).supplierId,
        items: [
          { variantId: v(0).id, quantity: 1, unitCost: 1 },
          { variantId: v(0).id, quantity: 2, unitCost: 1 },
        ],
      },
    })
    expect(dup.status()).toBe(400)

    await page.getByRole('button', { name: 'Mark as ordered' }).click()
    await page.getByRole('dialog', { name: /as ordered\?$/ }).getByRole('button', { name: 'Mark as ordered' }).click()
    await expect(page.locator('[data-status="ORDERED"]')).toBeVisible()
    await expect(page.getByRole('combobox')).toHaveCount(0)

    const edit = await page.request.patch(`/api/purchase-orders/${id}`, {
      headers: CSRF,
      data: { supplierId: 'x', items: [{ variantId: v(0).id, quantity: 1, unitCost: 1 }] },
    })
    expect(edit.status()).toBe(409)
    expect(((await edit.json()) as { code: string }).code).toBe('NOT_DRAFT')

    await page.getByRole('button', { name: 'Receive into stock' }).click()
    const receive = page.getByRole('dialog', { name: /into stock\?$/ })
    await expect(receive.getByTestId('receive-line').nth(0)).toContainText('4 to 9')
    await expect(receive.getByTestId('receive-line').nth(1)).toContainText('0 to 3')
    await receive.getByRole('button', { name: 'Receive into stock' }).click()
    await expect(page.locator('[data-status="RECEIVED"]')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Receive into stock' })).toHaveCount(0)

    const again = await page.request.post(`/api/purchase-orders/${id}/receive`, { headers: CSRF })
    expect(again.status()).toBe(409)
    expect(((await again.json()) as { code: string }).code).toBe('BAD_STATUS')

    expect((await db().variant.findUniqueOrThrow({ where: { id: v(0).id } })).stock).toBe(9)
    expect((await db().variant.findUniqueOrThrow({ where: { id: v(1).id } })).stock).toBe(3)

    await page.goto(`/inventory?q=${encodeURIComponent(catalog!.run)}`)
    await expect(page.getByRole('row').filter({ hasText: v(0).sku }).locator('[data-stock-state]')).toContainText('9')
    await page.getByRole('button', { name: `History for ${v(1).sku}` }).click()
    await expect(page.getByRole('dialog', { name: 'Stock history' }).getByTestId('movement').first()).toContainText('Purchase')
  })

  test('OWNER: cancel a draft', async ({ page }) => {
    await signIn(page, USERS.owner)
    const supplierId = await createSupplierViaApi(page, 'Cancel')
    const res = await page.request.post('/api/purchase-orders', {
      headers: CSRF,
      data: { supplierId, items: [{ variantId: v(0).id, quantity: 1, unitCost: 100_00 }] },
    })
    const { id, number } = (await res.json()) as { id: string; number: string }
    await page.goto(`/purchase-orders/${id}`)
    await page.getByRole('button', { name: 'Cancel order' }).click()
    await page.getByRole('dialog', { name: `Cancel ${number}?` }).getByRole('button', { name: 'Cancel order' }).click()
    await expect(page.locator('[data-status="CANCELLED"]')).toBeVisible()
    expect((await db().purchaseOrder.findUniqueOrThrow({ where: { id } })).status).toBe('CANCELLED')
  })

  for (const user of [USERS.accountant, USERS.manager]) {
    test(`${user.role}: sees purchase orders with their costs`, async ({ page }) => {
      await signIn(page, user)
      const supplierId = await createSupplierViaApi(page, `Costs ${user.role}`)
      const res = await page.request.post('/api/purchase-orders', {
        headers: CSRF,
        data: { supplierId, items: [{ variantId: v(0).id, quantity: 2, unitCost: 120_000_00 }] },
      })
      expect(res.status()).toBe(201)
      const { id } = (await res.json()) as { id: string }
      await page.goto(`/purchase-orders/${id}`)
      await expect(page.getByRole('status', { name: 'Order total' })).toHaveText('Rs 240,000')
    })
  }

  test('STAFF: purchase orders and suppliers are forbidden (page and API)', async ({ page }) => {
    await signIn(page, USERS.staff)
    await page.goto('/suppliers')
    await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
    expect((await page.request.get('/api/purchase-orders')).status()).toBe(403)
  })
})
