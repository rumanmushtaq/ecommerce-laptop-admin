import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  addMovement,
  addOrder,
  addSupplier,
  createState,
  expectNoHorizontalScroll,
  mockApi,
  PHONE,
  type MockState,
} from './inventory-helpers'

/**
 * Suppliers and purchase orders against the in-memory API in inventory-helpers.ts (page.route).
 * Real-API flows are in purchasing-api.spec.ts.
 */

const supplierTable = (page: Page) => page.getByRole('table', { name: 'Suppliers' })
const supplierRow = (page: Page, name: string) => supplierTable(page).getByRole('row').filter({ hasText: name })
const item = (page: Page, n: number) => page.getByRole('group', { name: `Item ${n}` })

async function pickVariant(scope: Locator, search: string, optionText: string | RegExp) {
  const picker = scope.getByRole('combobox', { name: 'Product' })
  await picker.fill(search)
  await scope.getByRole('option').filter({ hasText: optionText }).click()
}

/**
 * MoneyField swaps "180,000" for "180000" when it gains focus. Playwright's fill() selects the text before
 * focusing, so that swap drops the selection and the typed text would be appended: focus it first.
 */
async function fillMoney(field: Locator, rupees: string) {
  await field.click()
  await field.fill(rupees)
}

async function fillItem(page: Page, n: number, search: string, qty: string, rupees: string) {
  const row = item(page, n)
  await pickVariant(row, search, search.toUpperCase())
  await row.getByLabel('Quantity').fill(qty)
  await fillMoney(row.getByLabel('Unit cost'), rupees)
}

function withSupplier(role: MockState['role'] = 'OWNER') {
  const state = createState(role)
  const supplier = addSupplier(state, 'Galaxy Traders', { contactName: 'Imran', phone: '0300-1234567' })
  return { state, supplier }
}

test.describe('suppliers (UI, mocked API)', () => {
  test('add (with validation), edit and delete a supplier; the table updates in place', async ({ page }) => {
    const api = await mockApi(page, createState('OWNER'))
    await page.goto('/suppliers')
    await expect(page.getByRole('heading', { name: 'Suppliers', level: 1 })).toBeVisible()
    await expect(page.getByText('No suppliers yet')).toBeVisible()

    await page.getByRole('button', { name: 'Add supplier' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add supplier' })
    await dialog.getByRole('button', { name: 'Add supplier' }).click()
    await expect(dialog.getByText('At least 2 characters')).toBeVisible()
    await dialog.getByLabel('Supplier name').fill('Lahore Laptops Wholesale')
    await dialog.getByLabel('Email').fill('not-an-email')
    await dialog.getByRole('button', { name: 'Add supplier' }).click()
    await expect(dialog.getByText('Enter a valid email')).toBeVisible()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)

    await dialog.getByLabel('Email').fill('Sales@LLW.pk')
    await dialog.getByLabel('Contact person').fill('Nadia')
    await dialog.getByLabel('Phone').fill('042-111-222')
    await dialog.getByRole('button', { name: 'Add supplier' }).click()
    await expect(dialog).toBeHidden()
    const row = supplierRow(page, 'Lahore Laptops Wholesale')
    await expect(row).toContainText('Nadia')
    await expect(row).toContainText('sales@llw.pk')
    await expect(page.getByText('1 supplier', { exact: true })).toBeVisible()
    expect(api.calls.find((c) => c.method === 'POST')?.body).toMatchObject({ name: 'Lahore Laptops Wholesale', email: 'sales@llw.pk' })
    expect(api.calls.filter((c) => c.method === 'GET' && c.path.startsWith('/suppliers?'))).toHaveLength(1)

    await page.getByRole('button', { name: 'Edit Lahore Laptops Wholesale' }).click()
    const edit = page.getByRole('dialog', { name: 'Edit Lahore Laptops Wholesale' })
    await expect(edit.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    await edit.getByLabel('Phone').fill('042-999-000')
    await edit.getByRole('button', { name: 'Save changes' }).click()
    await expect(edit).toBeHidden()
    await expect(row).toContainText('042-999-000')
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ phone: '042-999-000' })

    await page.getByRole('button', { name: 'Delete Lahore Laptops Wholesale' }).click()
    const del = page.getByRole('dialog', { name: 'Delete supplier?' })
    await expect(del).toContainText('It has no purchase orders')
    await del.getByRole('button', { name: 'Delete supplier' }).click()
    await expect(del).toBeHidden()
    await expect(page.getByText('No suppliers yet')).toBeVisible()
  })

  test('deleting a supplier that has purchase orders shows the IN_USE message', async ({ page }) => {
    const { state, supplier } = withSupplier()
    addOrder(state, supplier, [{ variantId: 'var-1', quantity: 1, unitCost: 100 }])
    await mockApi(page, state)
    await page.goto('/suppliers')
    await expect(supplierRow(page, 'Galaxy Traders')).toContainText('Imran')
    await page.getByRole('button', { name: 'Delete Galaxy Traders' }).click()
    const del = page.getByRole('dialog', { name: 'Delete supplier?' })
    await del.getByRole('button', { name: 'Delete supplier' }).click()
    await expect(del.getByRole('alert')).toContainText("Galaxy Traders has purchase orders, so it can't be deleted")
    await expect(del.getByRole('button', { name: 'Delete supplier' })).toHaveCount(0)
    await del.getByRole('button', { name: 'Close' }).first().click()
    await expect(del).toBeHidden()
    await expect(supplierRow(page, 'Galaxy Traders')).toBeVisible()
  })

  test('search goes to the server and lives in the URL', async ({ page }) => {
    const { state } = withSupplier()
    addSupplier(state, 'Karachi Components')
    const api = await mockApi(page, state)
    await page.goto('/suppliers')
    await expect(supplierTable(page).getByRole('row')).toHaveCount(3)
    await page.getByLabel('Search suppliers').fill('karachi')
    await expect(page).toHaveURL(/\?q=karachi/)
    await expect(supplierTable(page).getByRole('row')).toHaveCount(2)
    expect(api.calls.some((c) => c.path.includes('q=karachi'))).toBe(true)
    await page.reload()
    await expect(page.getByLabel('Search suppliers')).toHaveValue('karachi')
    await expect(supplierRow(page, 'Karachi Components')).toBeVisible()
  })
})

test.describe('purchase orders (UI, mocked API)', () => {
  test('create with 2 items: line totals and the grand total add up; saved as a draft', async ({ page }) => {
    const { state } = withSupplier()
    const api = await mockApi(page, state)
    await page.goto('/purchase-orders')
    await expect(page.getByText('No purchase orders yet')).toBeVisible()
    await page.getByRole('link', { name: 'New purchase order' }).click()
    await expect(page).toHaveURL('/purchase-orders/new')

    await page.getByLabel('Supplier').selectOption({ label: 'Galaxy Traders' })
    await fillItem(page, 1, 'nx-aura-16', '5', '150000')
    await expect(item(page, 1).getByRole('status', { name: 'Line total for item 1' })).toHaveText('Rs 750,000')
    await expect(item(page, 1)).toContainText('12 in stock now → 17 after receiving')

    await page.getByRole('button', { name: 'Add item' }).click()
    await fillItem(page, 2, 'nx-vega', '2', '90000.50')
    await expect(item(page, 2).getByRole('status', { name: 'Line total for item 2' })).toHaveText('Rs 180,001')
    await expect(page.getByRole('status', { name: 'Order total' })).toHaveText('Rs 930,001')
    await expect(page.getByText('2 lines · 7 units')).toBeVisible()

    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page).toHaveURL('/purchase-orders/po-1')
    await expect(page.getByRole('heading', { name: 'PO-00001' })).toBeVisible()
    await expect(page.locator('[data-status="DRAFT"]')).toBeVisible()
    expect(api.calls.find((c) => c.method === 'POST' && c.path === '/purchase-orders')?.body).toEqual({
      supplierId: 'sup-1',
      items: [
        { variantId: 'var-1', quantity: 5, unitCost: 150_000_00 },
        { variantId: 'var-3', quantity: 2, unitCost: 90_000_50 },
      ],
    })

    await page.getByRole('link', { name: 'Purchase orders' }).first().click()
    const row = page.getByRole('row', { name: 'Open PO-00001' })
    await expect(row).toContainText('Galaxy Traders')
    await expect(row).toContainText('Draft')
    await expect(row).toContainText('2 items · 7 units')
    await expect(row).toContainText('Rs 930,001')
  })

  test('empty order: supplier, product and cost errors; nothing is sent', async ({ page }) => {
    const { state } = withSupplier()
    const api = await mockApi(page, state)
    await page.goto('/purchase-orders/new')
    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByText('Choose a supplier', { exact: true })).toBeVisible()
    await expect(item(page, 1).getByText('Choose a product')).toBeVisible()
    await expect(item(page, 1).getByText('Enter the cost per unit')).toBeVisible()
    await item(page, 1).getByLabel('Quantity').fill('0')
    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(item(page, 1).getByText('At least 1')).toBeVisible()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)
    // Only one line: it can't be removed
    await expect(page.getByRole('button', { name: 'Remove item 1' })).toHaveCount(0)
  })

  test('the same variant twice is rejected on the line and the order is not sent', async ({ page }) => {
    const { state } = withSupplier()
    const api = await mockApi(page, state)
    await page.goto('/purchase-orders/new')
    await page.getByLabel('Supplier').selectOption({ label: 'Galaxy Traders' })
    await fillItem(page, 1, 'nx-aura-16', '2', '100000')
    await page.getByRole('button', { name: 'Add item' }).click()
    const second = item(page, 2)
    await second.getByRole('combobox', { name: 'Product' }).fill('aura')
    await expect(second.getByRole('option').filter({ hasText: 'NX-AURA-16-512' })).toContainText('Already added')
    await second.getByRole('option').filter({ hasText: 'NX-AURA-16-512' }).click()
    await expect(second.getByText('Already in item 1. Change the quantity there instead.')).toBeVisible()
    await fillMoney(second.getByLabel('Unit cost'), '100000')

    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'Each product variant only once' })).toBeVisible()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)

    // Removing the duplicate line fixes it
    await page.getByRole('button', { name: 'Remove item 2' }).click()
    await expect(page.getByText('Already in item 1')).toHaveCount(0)
    await page.getByRole('button', { name: 'Create draft' }).click()
    await expect(page).toHaveURL('/purchase-orders/po-1')
  })

  test('order → receive: stock change preview, inventory goes up, PO becomes read-only and can’t be received again', async ({ page }) => {
    const { state, supplier } = withSupplier()
    addOrder(state, supplier, [
      { variantId: 'var-1', quantity: 5, unitCost: 150_000_00 },
      { variantId: 'var-3', quantity: 2, unitCost: 90_000_00 },
    ])
    const api = await mockApi(page, state)

    // Load inventory first so its cache is warm: receiving must refresh it
    await page.goto('/inventory')
    await expect(page.getByRole('row').filter({ hasText: 'NX-AURA-16-512' })).toContainText('12')
    await page.getByRole('link', { name: 'Purchase orders' }).first().click()
    await page.getByRole('row', { name: 'Open PO-00001' }).click()
    await expect(page.getByRole('heading', { name: 'PO-00001' })).toBeVisible()

    await page.getByRole('button', { name: 'Mark as ordered' }).click()
    const orderDialog = page.getByRole('dialog', { name: 'Mark PO-00001 as ordered?' })
    await orderDialog.getByRole('button', { name: 'Mark as ordered' }).click()
    await expect(orderDialog).toBeHidden()
    await expect(page.locator('[data-status="ORDERED"]')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'PO-00001 is marked as ordered' })).toBeVisible()
    // Locked: no inputs, no save
    await expect(page.getByRole('combobox')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0)
    await expect(page.getByText('Locked after ordering')).toBeVisible()
    await expect(page.getByTestId('po-line')).toHaveCount(2)
    await expect(page.getByRole('status', { name: 'Order total' })).toHaveText('Rs 930,000')

    await page.getByRole('button', { name: 'Receive into stock' }).click()
    const receive = page.getByRole('dialog', { name: 'Receive PO-00001 into stock?' })
    await expect(receive).toContainText('Adds 7 units across 2 variants')
    const lines = receive.getByTestId('receive-line')
    await expect(lines.nth(0)).toContainText('12 to 17')
    await expect(lines.nth(0)).toContainText('+5')
    await expect(lines.nth(1)).toContainText('0 to 2')
    await receive.getByRole('button', { name: 'Receive into stock' }).click()
    await expect(receive).toBeHidden()
    await expect(page.locator('[data-status="RECEIVED"]')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'PO-00001 received: 7 units added to inventory' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Receive into stock' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0)
    expect(api.calls.filter((c) => c.path === '/purchase-orders/po-1/receive')).toHaveLength(1)

    // Client-side navigation: the warm inventory cache was invalidated by the receive
    await page.getByRole('link', { name: 'Inventory' }).first().click()
    await expect(page.getByRole('row').filter({ hasText: 'NX-AURA-16-512' }).locator('[data-stock-state]')).toContainText('17')
    await expect(page.getByRole('row').filter({ hasText: 'NX-VEGA-27' }).locator('[data-stock-state]')).toContainText('2')
    await page.getByRole('button', { name: 'History for NX-VEGA-27' }).click()
    const panel = page.getByRole('dialog', { name: 'Stock history' })
    await expect(panel.getByTestId('movement').first()).toContainText('Purchase')
    await expect(panel.getByRole('link', { name: 'PO-00001' })).toBeVisible()
  })

  test('receiving twice is blocked: BAD_STATUS shows an alert and the real (received) state', async ({ page }) => {
    const { state, supplier } = withSupplier()
    const po = addOrder(state, supplier, [{ variantId: 'var-1', quantity: 5, unitCost: 1000_00 }], 'ORDERED')
    await mockApi(page, state)
    await page.goto(`/purchase-orders/${po.id}`)
    await expect(page.getByRole('button', { name: 'Receive into stock' })).toBeVisible()

    // Another tab receives it first
    po.status = 'RECEIVED'
    po.receivedAt = new Date().toISOString()
    addMovement(state, 'var-1', { type: 'PURCHASE', quantity: 5 })

    await page.getByRole('button', { name: 'Receive into stock' }).click()
    await page.getByRole('dialog', { name: /Receive PO-00001/ }).getByRole('button', { name: 'Receive into stock' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'This purchase order is received' })).toBeVisible()
    await expect(page.locator('[data-status="RECEIVED"]')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Receive into stock' })).toHaveCount(0)
    expect(state.rows[0]!.stock, 'stock added once').toBe(17)
  })

  test('editing after it was ordered elsewhere: NOT_DRAFT alert, then the read-only view', async ({ page }) => {
    const { state, supplier } = withSupplier()
    const po = addOrder(state, supplier, [{ variantId: 'var-1', quantity: 5, unitCost: 1000_00 }])
    const api = await mockApi(page, state)
    await page.goto(`/purchase-orders/${po.id}`)
    const qty = item(page, 1).getByLabel('Quantity')
    await expect(qty).toHaveValue('5')

    // Unsaved changes: ordering waits for a save
    await qty.fill('8')
    await expect(page.getByRole('button', { name: 'Mark as ordered' })).toBeDisabled()

    po.status = 'ORDERED'
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'Only draft purchase orders can be edited' })).toBeVisible()
    await expect(page.locator('[data-status="ORDERED"]')).toBeVisible()
    await expect(page.getByRole('combobox')).toHaveCount(0)
    await expect(page.getByTestId('po-line')).toContainText('5')
    expect(api.calls.filter((c) => c.method === 'PATCH')).toHaveLength(1)
  })

  test('saving a draft keeps it editable; "Mark as ordered" needs the changes saved first', async ({ page }) => {
    const { state, supplier } = withSupplier()
    const po = addOrder(state, supplier, [{ variantId: 'var-1', quantity: 5, unitCost: 1000_00 }])
    const api = await mockApi(page, state)
    await page.goto(`/purchase-orders/${po.id}`)
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    await item(page, 1).getByLabel('Quantity').fill('8')
    await expect(page.getByRole('button', { name: 'Mark as ordered' })).toBeDisabled()
    await expect(page.getByRole('status', { name: 'Order total' })).toHaveText('Rs 8,000')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Mark as ordered' })).toBeEnabled()
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ items: [{ variantId: 'var-1', quantity: 8, unitCost: 1000_00 }] })
  })

  test('cancel a draft: confirm, then Cancelled and read-only', async ({ page }) => {
    const { state, supplier } = withSupplier()
    const po = addOrder(state, supplier, [{ variantId: 'var-2', quantity: 1, unitCost: 5000_00 }])
    await mockApi(page, state)
    await page.goto(`/purchase-orders/${po.id}`)
    await page.getByRole('button', { name: 'Cancel order' }).click()
    const dialog = page.getByRole('dialog', { name: 'Cancel PO-00001?' })
    await dialog.getByRole('button', { name: 'Keep order' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.locator('[data-status="DRAFT"]')).toBeVisible()

    await page.getByRole('button', { name: 'Cancel order' }).click()
    await dialog.getByRole('button', { name: 'Cancel order' }).click()
    await expect(page.locator('[data-status="CANCELLED"]')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'PO-00001 was cancelled' })).toBeVisible()
    await expect(page.getByRole('combobox')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Receive|Mark as ordered|Cancel order/ })).toHaveCount(0)
    expect(state.rows[1]!.stock).toBe(2)
  })

  test('cancel an ordered PO; a stale cancel gets BAD_STATUS', async ({ page }) => {
    const { state, supplier } = withSupplier()
    const a = addOrder(state, supplier, [{ variantId: 'var-1', quantity: 1, unitCost: 100 }], 'ORDERED')
    const b = addOrder(state, supplier, [{ variantId: 'var-1', quantity: 1, unitCost: 100 }], 'ORDERED')
    await mockApi(page, state)
    await page.goto(`/purchase-orders/${a.id}`)
    await page.getByRole('button', { name: 'Cancel order' }).click()
    await page.getByRole('dialog', { name: `Cancel ${a.number}?` }).getByRole('button', { name: 'Cancel order' }).click()
    await expect(page.locator('[data-status="CANCELLED"]')).toBeVisible()

    await page.goto(`/purchase-orders/${b.id}`)
    await expect(page.getByRole('button', { name: 'Cancel order' })).toBeVisible()
    b.status = 'RECEIVED'
    await page.getByRole('button', { name: 'Cancel order' }).click()
    await page.getByRole('dialog', { name: `Cancel ${b.number}?` }).getByRole('button', { name: 'Cancel order' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'This purchase order is received' })).toBeVisible()
    await expect(page.locator('[data-status="RECEIVED"]')).toBeVisible()
  })

  test('list: status and supplier filters live in the URL; a row opens the order', async ({ page }) => {
    const { state, supplier } = withSupplier()
    const other = addSupplier(state, 'Karachi Components')
    addOrder(state, supplier, [{ variantId: 'var-1', quantity: 1, unitCost: 100_00 }])
    addOrder(state, supplier, [{ variantId: 'var-2', quantity: 3, unitCost: 100_00 }], 'ORDERED')
    addOrder(state, other, [{ variantId: 'var-3', quantity: 2, unitCost: 100_00 }], 'ORDERED')
    const api = await mockApi(page, state)
    await page.goto('/purchase-orders')
    const rows = page.getByRole('table', { name: 'Purchase orders' }).getByRole('row')
    await expect(rows).toHaveCount(4)

    await page.getByLabel('Status').selectOption('ORDERED')
    await expect(page).toHaveURL(/status=ORDERED/)
    await expect(rows).toHaveCount(3)
    await page.getByLabel('Supplier').selectOption({ label: 'Karachi Components' })
    await expect(page).toHaveURL(new RegExp(`supplier=${other.id}`))
    await expect(rows).toHaveCount(2)
    expect(api.calls.some((c) => c.path.includes('status=ORDERED') && c.path.includes(`supplierId=${other.id}`))).toBe(true)

    await page.reload()
    await expect(page.getByLabel('Status')).toHaveValue('ORDERED')
    await expect(page.getByLabel('Supplier')).toHaveValue(other.id)
    await page.getByRole('row', { name: 'Open PO-00003' }).click()
    await expect(page).toHaveURL('/purchase-orders/po-3')
    await expect(page.getByRole('heading', { name: 'PO-00003' })).toBeVisible()
  })

  test('supplier "Orders" count links to its filtered purchase orders', async ({ page }) => {
    const { state, supplier } = withSupplier()
    addOrder(state, supplier, [{ variantId: 'var-1', quantity: 1, unitCost: 100_00 }])
    await mockApi(page, state)
    await page.goto('/suppliers')
    await page.getByRole('link', { name: '1 purchase order from Galaxy Traders' }).click()
    await expect(page).toHaveURL(`/purchase-orders?supplier=${supplier.id}`)
    await expect(page.getByLabel('Supplier')).toHaveValue(supplier.id)
  })

  test('unknown purchase order: not-found message', async ({ page }) => {
    await mockApi(page, createState('OWNER'))
    await page.goto('/purchase-orders/po-missing')
    await expect(page.getByRole('alert').filter({ hasText: 'This purchase order doesn’t exist' })).toBeVisible()
  })
})

test.describe('purchasing permissions (UI, mocked API)', () => {
  for (const role of ['ACCOUNTANT', 'MANAGER'] as const) {
    test(`${role}: sees purchase orders with their costs and can receive`, async ({ page }) => {
      const { state, supplier } = withSupplier(role)
      addOrder(state, supplier, [{ variantId: 'var-1', quantity: 4, unitCost: 120_000_00 }], 'ORDERED')
      await mockApi(page, state)
      await page.goto('/purchase-orders')
      await expect(page.getByRole('link', { name: 'Suppliers' }).first()).toBeVisible()
      const row = page.getByRole('row', { name: 'Open PO-00001' })
      await expect(row).toContainText('Rs 480,000')
      await row.click()
      await expect(page.getByTestId('po-line')).toContainText('Rs 120,000 each')
      await expect(page.getByRole('status', { name: 'Order total' })).toHaveText('Rs 480,000')
      await page.getByRole('button', { name: 'Receive into stock' }).click()
      await page.getByRole('dialog', { name: /Receive PO-00001/ }).getByRole('button', { name: 'Receive into stock' }).click()
      await expect(page.locator('[data-status="RECEIVED"]')).toBeVisible()
    })
  }

  test('MANAGER: new PO shows unit costs; the picker does not prefill a cost it cannot see', async ({ page }) => {
    const { state } = withSupplier('MANAGER')
    await mockApi(page, state)
    await page.goto('/purchase-orders/new')
    await pickVariant(item(page, 1), 'nx-aura-16', 'NX-AURA-16-512')
    await expect(item(page, 1).getByLabel('Unit cost')).toHaveValue('')
  })

  test('OWNER: picking a variant suggests its current cost', async ({ page }) => {
    const { state } = withSupplier('OWNER')
    await mockApi(page, state)
    await page.goto('/purchase-orders/new')
    await pickVariant(item(page, 1), 'nx-aura-16', 'NX-AURA-16-512')
    await expect(item(page, 1).getByLabel('Unit cost')).toHaveValue('180,000')
  })
})

test.describe('purchasing at 390 px (UI, mocked API)', () => {
  test.use({ viewport: PHONE })

  test('suppliers, the PO list, the editor and a read-only PO fit without sideways scroll', async ({ page }) => {
    const { state, supplier } = withSupplier()
    addOrder(state, supplier, [{ variantId: 'var-1', quantity: 4, unitCost: 120_000_00 }], 'ORDERED')
    await mockApi(page, state)

    await page.goto('/suppliers')
    await expect(supplierRow(page, 'Galaxy Traders')).toBeVisible()
    await expectNoHorizontalScroll(page)

    await page.goto('/purchase-orders')
    await expect(page.getByRole('row', { name: 'Open PO-00001' })).toBeVisible()
    await expectNoHorizontalScroll(page)

    await page.goto('/purchase-orders/new')
    await page.getByLabel('Supplier').selectOption({ label: 'Galaxy Traders' })
    await fillItem(page, 1, 'nx-aura-16', '2', '150000')
    await page.getByRole('button', { name: 'Add item' }).click()
    await expect(item(page, 2)).toBeVisible()
    await expectNoHorizontalScroll(page)

    await page.goto('/purchase-orders/po-1')
    await expect(page.getByTestId('po-line')).toBeVisible()
    await expectNoHorizontalScroll(page)
  })
})
