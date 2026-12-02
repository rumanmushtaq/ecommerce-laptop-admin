import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { addMovement, addOrder, addSupplier, createState, mockApi, PHONE, type RowSeed } from './inventory-helpers'

/**
 * Review screenshots of the inventory and purchasing pages (mocked data). Off by default:
 * E2E_SCREENSHOTS=<dir> npx playwright test e2e/inventory-screens
 */
const OUT = process.env.E2E_SCREENSHOTS

const ROWS: RowSeed[] = [
  { sku: 'NX-AURA14-16-512', product: 'Aura 14', variant: 'Obsidian · 16GB · 512GB', stock: 24, lowStockAt: 4, cost: 182_500_00 },
  { sku: 'NX-AURA14-32-1T', product: 'Aura 14', variant: 'Obsidian · 32GB · 1TB', stock: 3, lowStockAt: 4, cost: 241_000_00 },
  { sku: 'NX-AURA16-32-1T', product: 'Aura 16 Pro', variant: 'Graphite · 32GB · 1TB', stock: 11, lowStockAt: 3, cost: 312_000_00 },
  { sku: 'NX-AURA16-64-2T', product: 'Aura 16 Pro', variant: 'Graphite · 64GB · 2TB', stock: 0, lowStockAt: 2, cost: 398_000_00 },
  { sku: 'NX-HALO13-16-512', product: 'Halo 13 Air', variant: 'Silver · 16GB · 512GB', stock: 37, lowStockAt: 5, cost: 139_900_00 },
  { sku: 'NX-HALO13-16-1T', product: 'Halo 13 Air', variant: 'Ember · 16GB · 1TB', stock: 6, lowStockAt: 5, cost: 151_200_00 },
  { sku: 'NX-TITAN-RTX-4080', product: 'Titan Tower', variant: 'RTX 4080 · 64GB', stock: 2, lowStockAt: 2, cost: 525_000_00 },
  { sku: 'NX-TITAN-RTX-4090', product: 'Titan Tower', variant: 'RTX 4090 · 128GB', stock: 5, lowStockAt: 1, cost: 711_000_00 },
  { sku: 'NX-VEGA27-MATTE', product: 'Vega 27 Display', variant: 'Matte · 4K', stock: 14, lowStockAt: 3, cost: 96_500_00, categoryId: 'cat-displays' },
  { sku: 'NX-VEGA32-GLOSS', product: 'Vega 32 Display', variant: 'Gloss · 6K', stock: 0, lowStockAt: 2, cost: 188_000_00, categoryId: 'cat-displays' },
  { sku: 'NX-NOVA15-16-512', product: 'Nova 15', variant: 'Slate · 16GB · 512GB', stock: 19, lowStockAt: 4, cost: 121_000_00 },
  { sku: 'NX-NOVA15-32-1T', product: 'Nova 15', variant: 'Slate · 32GB · 1TB', stock: 8, lowStockAt: 4, cost: 158_400_00 },
]

function richState() {
  const state = createState('OWNER', ROWS)
  const galaxy = addSupplier(state, 'Galaxy Traders', { contactName: 'Imran Qureshi', phone: '0300-1234567', email: 'orders@galaxy.pk' })
  const lahore = addSupplier(state, 'Lahore Laptops Wholesale', { contactName: 'Nadia Butt', phone: '042-3571-1100', email: 'sales@llw.pk' })
  addSupplier(state, 'Karachi Components Co.', { contactName: 'Faisal Ahmed', phone: '021-3456-7890' })
  addSupplier(state, 'Hafeez Centre Distributors', { phone: '0321-7654321', email: 'hcd@example.pk' })
  const received = addOrder(state, galaxy, [
    { variantId: 'var-1', quantity: 10, unitCost: 180_000_00 },
    { variantId: 'var-5', quantity: 12, unitCost: 138_000_00 },
  ], 'RECEIVED')
  addOrder(state, lahore, [{ variantId: 'var-4', quantity: 4, unitCost: 395_000_00 }], 'ORDERED')
  addMovement(state, 'var-1', { type: 'PURCHASE', quantity: 10, unitCost: 180_000_00, reference: { kind: 'purchase', id: received.id, number: received.number } })
  addMovement(state, 'var-1', { type: 'SALE', quantity: -1, reference: { kind: 'order', id: 'o1', number: 'NX-10421' } })
  addMovement(state, 'var-1', { type: 'SALE', quantity: -2, reference: { kind: 'order', id: 'o2', number: 'NX-10436' } })
  addMovement(state, 'var-1', { type: 'RETURN', quantity: 1, note: 'Customer changed their mind, box sealed', reference: { kind: 'return', id: 'r1', number: 'RT-0012' } })
  addMovement(state, 'var-1', { type: 'ADJUSTMENT', quantity: -1, note: 'Screen cracked in the warehouse' })
  addMovement(state, 'var-1', { type: 'ADJUSTMENT', quantity: 3, note: 'Found in the back room during the stock count' })
  // Undo the stock the history added so the table shows the seeded numbers
  state.rows[0]!.stock = 24
  return state
}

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

    test('inventory, adjust dialog and history', async ({ page }) => {
      await mockApi(page, richState())
      await page.goto('/inventory')
      await expect(page.getByRole('row').filter({ hasText: 'NX-AURA14-16-512' })).toBeVisible()
      await shot(page, `inventory-${label}.png`)

      await page.getByRole('button', { name: 'Adjust stock for NX-AURA14-32-1T' }).click()
      const dialog = page.getByRole('dialog', { name: 'Adjust stock' })
      await dialog.getByRole('button', { name: 'Add 10', exact: true }).click()
      await dialog.getByLabel('Reason').fill('Restocked from the Hafeez Centre shop')
      await shot(page, `inventory-adjust-${label}.png`)
      await dialog.getByRole('button', { name: 'Cancel' }).click()

      await page.getByRole('button', { name: 'History for NX-AURA14-16-512' }).click()
      await expect(page.getByRole('dialog', { name: 'Stock history' }).getByTestId('movement').first()).toBeVisible()
      await shot(page, `inventory-history-${label}.png`)
    })

    test('suppliers', async ({ page }) => {
      await mockApi(page, richState())
      await page.goto('/suppliers')
      await expect(page.getByRole('row').filter({ hasText: 'Galaxy Traders' })).toBeVisible()
      await shot(page, `suppliers-${label}.png`)
    })

    test('purchase orders list and editor', async ({ page }) => {
      await mockApi(page, richState())
      await page.goto('/purchase-orders')
      await expect(page.getByRole('row', { name: 'Open PO-00001' })).toBeVisible()
      await shot(page, `purchase-orders-${label}.png`)

      await page.goto('/purchase-orders/new')
      await page.getByLabel('Supplier').selectOption({ label: 'Galaxy Traders' })
      for (const [n, sku, qty] of [
        [1, 'NX-AURA16-64-2T', '4'],
        [2, 'NX-HALO13-16-1T', '10'],
      ] as const) {
        if (n > 1) await page.getByRole('button', { name: 'Add item' }).click()
        const row = page.getByRole('group', { name: `Item ${n}` })
        await row.getByRole('combobox', { name: 'Product' }).fill(sku.toLowerCase())
        await row.getByRole('option').filter({ hasText: sku }).click()
        await row.getByLabel('Quantity').fill(qty)
      }
      await page.getByLabel('Notes').fill('Deliver to the DHA warehouse before Friday.')
      await page.getByRole('heading', { name: 'New purchase order' }).scrollIntoViewIfNeeded()
      await shot(page, `po-editor-${label}.png`)

      await page.goto('/purchase-orders/po-2')
      await expect(page.getByTestId('po-line')).toBeVisible()
      await shot(page, `po-ordered-${label}.png`)
    })
  })
}
