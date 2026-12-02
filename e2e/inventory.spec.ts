import { expect, test, type Page } from '@playwright/test'
import {
  addMovement,
  addOrder,
  addSupplier,
  createState,
  expectNoHorizontalScroll,
  mockApi,
  PHONE,
  type RowSeed,
} from './inventory-helpers'

/**
 * /inventory against the in-memory API in inventory-helpers.ts (page.route), so it runs while the
 * backend's phase 2 routes are still being built. Real-API flows are in inventory-api.spec.ts.
 */

async function openInventory(page: Page, query = '') {
  await page.goto(`/inventory${query}`)
  await expect(page.getByRole('heading', { name: 'Inventory', level: 1 })).toBeVisible()
}

const table = (page: Page) => page.getByRole('table', { name: 'Inventory' })
const rowFor = (page: Page, sku: string) => table(page).getByRole('row').filter({ hasText: sku })
const adjustDialog = (page: Page) => page.getByRole('dialog', { name: 'Adjust stock' })
const historyPanel = (page: Page) => page.getByRole('dialog', { name: 'Stock history' })

async function adjust(page: Page, sku: string, quantity: string, reason: string) {
  await page.getByRole('button', { name: `Adjust stock for ${sku}` }).click()
  const dialog = adjustDialog(page)
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Quantity change').fill(quantity)
  await dialog.getByLabel('Reason').fill(reason)
  await dialog.getByRole('button', { name: 'Save adjustment' }).click()
}

test.describe('inventory (UI, mocked API)', () => {
  test('owner: summary cards, stock colour states and the cost column', async ({ page }) => {
    await mockApi(page, createState('OWNER'))
    await openInventory(page)

    const summary = page.getByRole('region', { name: 'Stock summary' })
    await expect(summary).toContainText('Units in stock14')
    await expect(summary).toContainText('Low on stock1')
    await expect(summary).toContainText('Out of stock1')

    await expect(page.getByText('3 variants', { exact: true })).toBeVisible()
    await expect(rowFor(page, 'NX-AURA-16-512').locator('[data-stock-state="ok"]')).toContainText('12')
    await expect(rowFor(page, 'NX-AURA-32-1T').locator('[data-stock-state="low"]')).toContainText('2')
    await expect(rowFor(page, 'NX-VEGA-27').locator('[data-stock-state="out"]')).toContainText('0')
    await expect(rowFor(page, 'NX-AURA-16-512')).toContainText('Aura 14 › 16GB / 512GB')
    await expect(rowFor(page, 'NX-AURA-16-512')).toContainText('Laptops')

    await expect(table(page).getByRole('columnheader', { name: 'Cost' })).toBeVisible()
    await expect(rowFor(page, 'NX-AURA-16-512')).toContainText('Rs 180,000')
  })

  test('adjust +5 then −2: the row, the summary and the history update without a reload', async ({ page }) => {
    const api = await mockApi(page, createState('OWNER'))
    await openInventory(page)
    let navigations = 0
    page.on('framenavigated', (f) => {
      if (f === page.mainFrame()) navigations += 1
    })

    await adjust(page, 'NX-AURA-16-512', '5', 'Found a box in the back room')
    await expect(adjustDialog(page)).toBeHidden()
    await expect(rowFor(page, 'NX-AURA-16-512').locator('[data-stock-state]')).toContainText('17')

    await adjust(page, 'NX-AURA-16-512', '-2', 'Two screens cracked in transit')
    await expect(adjustDialog(page)).toBeHidden()
    await expect(rowFor(page, 'NX-AURA-16-512').locator('[data-stock-state]')).toContainText('15')
    await expect(page.getByRole('region', { name: 'Stock summary' })).toContainText('Units in stock17')

    const posts = api.calls.filter((c) => c.method === 'POST' && c.path === '/inventory/adjust')
    expect(posts.map((c) => c.body)).toEqual([
      { variantId: 'var-1', quantity: 5, note: 'Found a box in the back room' },
      { variantId: 'var-1', quantity: -2, note: 'Two screens cracked in transit' },
    ])

    await page.getByRole('button', { name: 'History for NX-AURA-16-512' }).click()
    const panel = historyPanel(page)
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('In stock: 15')
    const moves = panel.getByTestId('movement')
    await expect(moves).toHaveCount(2)
    await expect(moves.nth(0)).toContainText('Adjustment')
    await expect(moves.nth(0)).toContainText('−2')
    await expect(moves.nth(0)).toContainText('balance 15')
    await expect(moves.nth(0)).toContainText('Two screens cracked in transit')
    await expect(moves.nth(0)).toContainText('Ayesha Owner')
    await expect(moves.nth(1)).toContainText('+5')
    await expect(moves.nth(1)).toContainText('balance 17')
    expect(navigations, 'no page reload').toBe(0)
  })

  test('the dialog shows the resulting stock live, and the quick buttons change the quantity', async ({ page }) => {
    await mockApi(page, createState('OWNER'))
    await openInventory(page)
    await page.getByRole('button', { name: 'Adjust stock for NX-AURA-32-1T' }).click()
    const dialog = adjustDialog(page)
    const preview = dialog.getByTestId('stock-preview')
    await expect(preview).toContainText('Resulting stock 2')

    await dialog.getByRole('button', { name: 'Add 10', exact: true }).click()
    await dialog.getByRole('button', { name: 'Remove 1', exact: true }).click()
    await expect(dialog.getByLabel('Quantity change')).toHaveValue('9')
    await expect(preview).toContainText('Resulting stock 11')

    await dialog.getByLabel('Quantity change').fill('-5')
    await expect(preview).toContainText('below zero')
    await expect(preview).toContainText('Resulting stock -3')
  })

  test('removing more than is in stock: NEGATIVE_STOCK lands on the quantity field', async ({ page }) => {
    await mockApi(page, createState('OWNER'))
    await openInventory(page)
    await adjust(page, 'NX-AURA-32-1T', '-5', 'Stock count was off')
    const dialog = adjustDialog(page)
    await expect(dialog).toBeVisible()
    const quantity = dialog.getByLabel('Quantity change')
    await expect(quantity).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByText('Only 2 in stock: you can remove at most 2')).toBeVisible()
    await expect(quantity).toBeFocused()
    await expect(rowFor(page, 'NX-AURA-32-1T').locator('[data-stock-state]')).toContainText('2')
  })

  test('NEGATIVE_STOCK after someone else sold the units: error on the field, preview refreshes', async ({ page }) => {
    const api = await mockApi(page, createState('OWNER'))
    await openInventory(page)
    await page.getByRole('button', { name: 'Adjust stock for NX-AURA-16-512' }).click()
    // Meanwhile 11 of the 12 units are sold elsewhere
    addMovement(api.state, 'var-1', { type: 'SALE', quantity: -11 })
    const dialog = adjustDialog(page)
    await dialog.getByLabel('Quantity change').fill('-3')
    await dialog.getByLabel('Reason').fill('Damaged in storage')
    await dialog.getByRole('button', { name: 'Save adjustment' }).click()
    await expect(dialog.getByText('Only 1 in stock: you can remove at most 1')).toBeVisible()
    await expect(dialog.getByTestId('stock-preview')).toContainText('Resulting stock -2')
  })

  test('zero or empty quantity and a missing reason are caught in the form (nothing is sent)', async ({ page }) => {
    const api = await mockApi(page, createState('OWNER'))
    await openInventory(page)
    await page.getByRole('button', { name: 'Adjust stock for NX-AURA-16-512' }).click()
    const dialog = adjustDialog(page)

    await dialog.getByRole('button', { name: 'Save adjustment' }).click()
    await expect(dialog.getByText('Enter a quantity other than 0')).toBeVisible()
    await expect(dialog.getByText('Say why (at least 3 characters)')).toBeVisible()

    await dialog.getByLabel('Quantity change').fill('0')
    await dialog.getByLabel('Reason').fill('ok')
    await dialog.getByRole('button', { name: 'Save adjustment' }).click()
    await expect(dialog.getByText('Enter a quantity other than 0')).toBeVisible()
    await expect(dialog.getByText('Say why (at least 3 characters)')).toBeVisible()

    await dialog.getByLabel('Quantity change').fill('-')
    await dialog.getByRole('button', { name: 'Save adjustment' }).click()
    await expect(dialog.getByText('Enter a quantity other than 0')).toBeVisible()

    expect(api.calls.filter((c) => c.path === '/inventory/adjust')).toHaveLength(0)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
  })

  test('header "Adjust stock": pick the variant with the keyboard, then adjust', async ({ page }) => {
    const api = await mockApi(page, createState('OWNER'))
    await openInventory(page)
    await page.getByRole('button', { name: 'Adjust stock', exact: true }).click()
    const dialog = adjustDialog(page)
    const picker = dialog.getByRole('combobox', { name: 'Product' })
    await expect(picker).toBeFocused()

    // Submitting without a variant
    await dialog.getByLabel('Quantity change').fill('3')
    await dialog.getByLabel('Reason').fill('Recount')
    await dialog.getByRole('button', { name: 'Save adjustment' }).click()
    await expect(dialog.getByText('Choose a product variant')).toBeVisible()

    await picker.fill('vega')
    const listbox = dialog.getByRole('listbox', { name: 'Product variants' })
    await expect(listbox.getByRole('option')).toHaveCount(1)
    await expect(listbox.getByRole('option').first()).toContainText('0 in stock')
    await picker.press('ArrowDown')
    await picker.press('Enter')
    await expect(listbox).toBeHidden()
    await expect(picker).toHaveValue('NX-VEGA-27 · Vega 27 Display › Matte')
    await expect(dialog.getByTestId('stock-preview')).toContainText('Resulting stock 3')
    await dialog.getByRole('button', { name: 'Save adjustment' }).click()
    await expect(dialog).toBeHidden()
    await expect(rowFor(page, 'NX-VEGA-27').locator('[data-stock-state="ok"]')).toContainText('3')
    expect(api.calls.find((c) => c.path === '/inventory/adjust')?.body).toEqual({ variantId: 'var-3', quantity: 3, note: 'Recount' })
  })

  test('variant picker: Escape closes the list without closing the dialog; no matches message', async ({ page }) => {
    await mockApi(page, createState('OWNER'))
    await openInventory(page)
    await page.getByRole('button', { name: 'Adjust stock', exact: true }).click()
    const dialog = adjustDialog(page)
    const picker = dialog.getByRole('combobox', { name: 'Product' })
    await picker.fill('zzz-nothing')
    await expect(dialog.getByText('No variants match “zzz-nothing”.')).toBeVisible()
    await expect(picker).toHaveAttribute('aria-expanded', 'true')
    await picker.press('Escape')
    await expect(picker).toHaveAttribute('aria-expanded', 'false')
    await expect(dialog).toBeVisible()
  })

  test('"Low stock only", search and category live in the URL', async ({ page }) => {
    const api = await mockApi(page, createState('OWNER'))
    await openInventory(page)
    await expect(table(page).getByRole('row')).toHaveCount(4)

    await page.getByRole('button', { name: 'Low stock only' }).click()
    await expect(page).toHaveURL(/[?&]low=1/)
    await expect(page.getByRole('button', { name: 'Low stock only' })).toHaveAttribute('aria-pressed', 'true')
    await expect(rowFor(page, 'NX-AURA-16-512')).toHaveCount(0)
    await expect(table(page).getByRole('row')).toHaveCount(3)
    expect(api.calls.some((c) => c.path.startsWith('/inventory?') && c.path.includes('lowStock=true'))).toBe(true)

    // A fresh visit with the filter in the URL
    await page.goto('/inventory?low=1&category=cat-displays')
    await expect(page.getByRole('button', { name: 'Low stock only' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByLabel('Category')).toHaveValue('cat-displays')
    await expect(table(page).getByRole('row')).toHaveCount(2)
    await expect(rowFor(page, 'NX-VEGA-27')).toBeVisible()
    await expect(page.getByText('1 variant matches your filters')).toBeVisible()

    await page.getByRole('button', { name: 'Low stock only' }).click()
    await expect(page).not.toHaveURL(/low=1/)
    await page.getByLabel('Category').selectOption('')
    await expect(page).toHaveURL(/\/inventory$/)

    await page.getByLabel('Search inventory').fill('32gb')
    await expect(page).toHaveURL(/[?&]q=32gb/)
    await expect(table(page).getByRole('row')).toHaveCount(2)
    await expect(rowFor(page, 'NX-AURA-32-1T')).toBeVisible()

    await page.getByLabel('Search inventory').fill('no-such-thing')
    await expect(page.getByText('No variants match')).toBeVisible()
    await page.getByRole('button', { name: 'Clear search' }).click()
    await expect(table(page).getByRole('row')).toHaveCount(4)
  })

  test('server pagination: the next page is appended when the table is scrolled to the end', async ({ page }) => {
    const seeds: RowSeed[] = Array.from({ length: 120 }, (_, i) => ({
      sku: `NX-BULK-${String(i + 1).padStart(3, '0')}`,
      product: 'Bulk laptop',
      variant: `Config ${i + 1}`,
      stock: 10 + i,
    }))
    const api = await mockApi(page, createState('MANAGER', seeds))
    await openInventory(page)
    await expect(page.getByText('Showing 50 of 120')).toBeVisible()
    const box = table(page).locator('xpath=..')
    await box.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await expect(page.getByText('Showing 100 of 120')).toBeVisible()
    await box.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await expect(page.getByText('Showing 120 of 120')).toBeVisible()
    await box.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await expect(rowFor(page, 'NX-BULK-120')).toBeVisible()
    const listCalls = api.calls.filter((c) => c.path.startsWith('/inventory?') && c.path.includes('pageSize=50')).map((c) => new URL(c.path, 'http://x').searchParams.get('page'))
    expect(listCalls.slice(0, 3)).toEqual(['1', '2', '3'])
  })

  test('history: purchase links to its PO, older movements load with "Load older movements"', async ({ page }) => {
    const state = createState('OWNER')
    const supplier = addSupplier(state, 'Galaxy Traders')
    const po = addOrder(state, supplier, [{ variantId: 'var-2', quantity: 4, unitCost: 230_000_00 }], 'RECEIVED')
    addMovement(state, 'var-2', { type: 'PURCHASE', quantity: 4, unitCost: 230_000_00, reference: { kind: 'purchase', id: po.id, number: po.number } })
    for (let i = 0; i < 24; i += 1) addMovement(state, 'var-2', { type: i % 2 ? 'SALE' : 'RETURN', quantity: i % 2 ? -1 : 1, note: `Move ${i}` })
    await mockApi(page, state)
    await openInventory(page)

    await page.getByRole('button', { name: 'History for NX-AURA-32-1T' }).click()
    const panel = historyPanel(page)
    await expect(panel.getByText('Showing 20 of 25 movements')).toBeVisible()
    await expect(panel.getByTestId('movement')).toHaveCount(20)
    await panel.getByRole('button', { name: 'Load older movements' }).click()
    await expect(panel.getByTestId('movement')).toHaveCount(25)
    await expect(panel.getByRole('button', { name: 'Load older movements' })).toHaveCount(0)

    const purchase = panel.getByTestId('movement').last()
    await expect(purchase).toContainText('Purchase')
    await expect(purchase).toContainText('+4')
    await expect(purchase).toContainText('Rs 230,000 each')
    await purchase.getByRole('link', { name: po.number }).click()
    await expect(page).toHaveURL(`/purchase-orders/${po.id}`)
    await expect(page.getByRole('heading', { name: po.number })).toBeVisible()
  })

  test('history: an empty variant says so; Escape closes the panel', async ({ page }) => {
    await mockApi(page, createState('OWNER'))
    await openInventory(page)
    await page.getByRole('button', { name: 'History for NX-VEGA-27' }).click()
    const panel = historyPanel(page)
    await expect(panel.getByText('No stock movements yet')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
  })
})

test.describe('inventory permissions (UI, mocked API)', () => {
  test('MANAGER: can adjust, sees no cost column', async ({ page }) => {
    await mockApi(page, createState('MANAGER'))
    await openInventory(page)
    await expect(rowFor(page, 'NX-AURA-16-512')).toBeVisible()
    await expect(table(page).getByRole('columnheader', { name: 'Cost' })).toHaveCount(0)
    await expect(rowFor(page, 'NX-AURA-16-512')).not.toContainText('Rs')
    await expect(page.getByRole('button', { name: 'Adjust stock for NX-AURA-16-512' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Adjust stock', exact: true })).toBeVisible()
  })

  test('ACCOUNTANT: sees costs and history, but no Adjust buttons', async ({ page }) => {
    await mockApi(page, createState('ACCOUNTANT'))
    await openInventory(page)
    await expect(rowFor(page, 'NX-AURA-16-512')).toContainText('Rs 180,000')
    await expect(page.getByRole('button', { name: /^Adjust stock/ })).toHaveCount(0)
    await page.getByRole('button', { name: 'History for NX-AURA-16-512' }).click()
    await expect(historyPanel(page)).toBeVisible()
  })

  test('STAFF: inventory is read-only, no costs, no Suppliers/Purchase orders links, those pages are forbidden', async ({ page }) => {
    const state = createState('STAFF')
    const supplier = addSupplier(state, 'Galaxy Traders')
    const po = addOrder(state, supplier, [{ variantId: 'var-1', quantity: 2, unitCost: 1 }], 'RECEIVED')
    addMovement(state, 'var-1', { type: 'PURCHASE', quantity: 2, reference: { kind: 'purchase', id: po.id, number: po.number } })
    await mockApi(page, state)
    await openInventory(page)

    await expect(rowFor(page, 'NX-AURA-16-512')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Adjust stock/ })).toHaveCount(0)
    await expect(table(page).getByRole('columnheader', { name: 'Cost' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Suppliers' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Purchase orders' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Inventory' }).first()).toBeVisible()

    // History shows the PO number, but not as a link (no purchasing.manage)
    await page.getByRole('button', { name: 'History for NX-AURA-16-512' }).click()
    const panel = historyPanel(page)
    await expect(panel.getByText(po.number)).toBeVisible()
    await expect(panel.getByRole('link', { name: po.number })).toHaveCount(0)

    for (const path of ['/suppliers', '/purchase-orders', '/purchase-orders/new', `/purchase-orders/${po.id}`]) {
      await page.goto(path)
      await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
    }
  })
})

test.describe('inventory at 390 px (UI, mocked API)', () => {
  test.use({ viewport: PHONE })

  test('no sideways page scroll; adjust dialog and history panel fit', async ({ page }) => {
    await mockApi(page, createState('OWNER'))
    await openInventory(page)
    await expect(rowFor(page, 'NX-AURA-16-512')).toBeVisible()
    await expectNoHorizontalScroll(page)

    await page.getByRole('button', { name: 'Adjust stock', exact: true }).click()
    const dialog = adjustDialog(page)
    await expect(dialog).toBeVisible()
    const box = await dialog.boundingBox()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE.width)
    await expectNoHorizontalScroll(page)
    await dialog.getByRole('button', { name: 'Cancel' }).click()

    // The table scrolls sideways inside its own box to reach the actions
    await page.getByRole('button', { name: 'History for NX-AURA-16-512' }).scrollIntoViewIfNeeded()
    await page.getByRole('button', { name: 'History for NX-AURA-16-512' }).click()
    const panel = historyPanel(page)
    await expect(panel).toBeVisible()
    const p = await panel.boundingBox()
    expect(p!.x + p!.width).toBeLessThanOrEqual(PHONE.width)
    await expectNoHorizontalScroll(page)
  })
})
