import { expect, test } from '@playwright/test'
import { disconnectDb } from './db'
import { ADMIN_URL } from './env'
import { USERS } from './fixtures'
import { CSRF, signIn } from './helpers'
import { seedCatalog, type SeededCatalog } from './inventory-helpers'
import { deleteOrdersOf, deliverOrder, phase4Blocker, placeOrder, randomPhone, type RealOrder } from './returns-helpers'

/**
 * Customers against the real API: a guest places two orders through POST /checkout (one delivered, one
 * cancelled), then the list and detail screens are checked. Skips itself until the phase 4 routes exist.
 */

let catalog: SeededCatalog | undefined
let blocker: string | null = null
let delivered: RealOrder | undefined
let cancelled: RealOrder | undefined
let name = ''

test.beforeAll(async ({ browser }) => {
  blocker = await phase4Blocker(['/checkout'], ['/customers', '/customers/x'], ['Order', 'Customer'])
  if (blocker) return
  catalog = await seedCatalog([{ suffix: 'C1', name: '16GB / 512GB', stock: 10 }], 'Customers')
  name = `E2E ${catalog.run} Guest`
  const phone = randomPhone()
  const page = await browser.newPage({ baseURL: ADMIN_URL })
  try {
    delivered = await placeOrder(page, [{ variantId: catalog.variants[0]!.id, quantity: 1 }], { name, phone })
    cancelled = await placeOrder(page, [{ variantId: catalog.variants[0]!.id, quantity: 2 }], { name, phone })
    await signIn(page, USERS.owner)
    await deliverOrder(page, delivered.id)
    const res = await page.request.post(`/api/orders/${cancelled.id}/status`, { headers: CSRF, data: { status: 'CANCELLED' } })
    expect(res.status()).toBe(200)
  } finally {
    await page.close()
  }
})

test.afterAll(async () => {
  if (!blocker && delivered) await deleteOrdersOf([delivered.customerId])
  await catalog?.cleanup()
  await disconnectDb()
})

test.beforeEach(() => {
  test.skip(Boolean(blocker), blocker ?? '')
})

test.describe('customers (real API)', () => {
  test('search by name and phone, account filter and sort in the URL', async ({ page }) => {
    await signIn(page, USERS.staff)
    await page.goto(`/customers?q=${encodeURIComponent(catalog!.run)}`)
    const row = page.getByRole('row', { name: `Open ${name}` })
    await expect(row).toBeVisible()
    await expect(row.locator('[data-account]')).toHaveText('Guest')

    await page.getByLabel('Search customers').fill(delivered!.phone)
    await expect(row).toBeVisible()

    await page.getByLabel('Account', { exact: true }).selectOption({ label: 'Has an account' })
    await expect(page).toHaveURL(/hasAccount=true/)
    await expect(page.getByText('No customers match')).toBeVisible()
    await page.getByLabel('Account', { exact: true }).selectOption({ label: 'Guests only' })
    await expect(page).toHaveURL(/hasAccount=false/)
    await expect(row).toBeVisible()

    await page.getByLabel('Sort customers').selectOption({ label: 'Name A–Z' })
    await expect(page).toHaveURL(/sort=name/)
    await expect(row).toBeVisible()
    await page.reload()
    await expect(page.getByLabel('Sort customers')).toHaveValue('name:asc')
    await expect(row).toBeVisible()
  })

  test('detail: stats leave out the cancelled order; orders link to the order pages', async ({ page }) => {
    await signIn(page, USERS.accountant)
    await page.goto(`/customers/${delivered!.customerId}`)
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    await expect(page.getByTestId('stat-spent')).toHaveText(`Rs ${(delivered!.total / 100).toLocaleString('en-US')}`)
    const orders = page.getByRole('table', { name: 'Customer orders' })
    await expect(orders.getByRole('row').filter({ has: page.getByRole('cell') })).toHaveCount(2)
    await expect(orders.getByRole('link', { name: delivered!.number })).toHaveAttribute('href', `/orders/${delivered!.id}`)
    await expect(orders.getByRole('link', { name: cancelled!.number })).toHaveAttribute('href', `/orders/${cancelled!.id}`)
    await expect(page.getByTestId('customer-address')).toHaveCount(1)
    await expect(page.getByRole('group', { name: 'Contact' }).getByRole('link', { name: 'Call' })).toHaveAttribute('href', /^tel:\+923/)
  })
})
