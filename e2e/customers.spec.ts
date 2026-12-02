import { expect, test, type Page } from '@playwright/test'
import { createReturnsState, expectNoHorizontalScroll, mockReturnsApi, PHONE } from './returns-helpers'

/**
 * Customers list and detail against the in-memory API in returns-helpers.ts (page.route).
 * Real-API checks are in customers-api.spec.ts.
 */

const table = (page: Page) => page.getByRole('table', { name: 'Customers' })
const rows = (page: Page) => table(page).getByRole('row').filter({ has: page.getByRole('cell') })
const rowFor = (page: Page, name: string) => page.getByRole('row', { name: `Open ${name}` })

async function names(page: Page) {
  return rows(page).evaluateAll((els) => els.map((el) => el.querySelector('[role="cell"] span span')?.textContent ?? ''))
}

test.describe('customers list (mocked API)', () => {
  test('search, account filter and sort live in the URL', async ({ page }) => {
    const state = createReturnsState('OWNER')
    const api = await mockReturnsApi(page, state)
    const top = [...state.customers].sort((a, b) => b.totalSpent - a.totalSpent)[0]!
    await page.goto('/customers')
    await expect(page.getByRole('heading', { name: 'Customers', level: 1 })).toBeVisible()
    await expect(page.getByText('6 customers', { exact: true })).toBeVisible()

    // Default: top spenders first
    await expect(rows(page)).toHaveCount(6)
    expect((await names(page))[0]).toBe(top.name)
    expect(api.calls.find((c) => c.path.startsWith('/customers?'))?.path).toContain('sort=totalSpent%3Adesc')
    const sara = rowFor(page, 'Sara Ahmed')
    await expect(sara).toContainText('0300 1234567')
    await expect(sara).toContainText('sara.ahmed@example.pk')
    await expect(sara.locator('[data-account]')).toHaveText('Account')
    await expect(rowFor(page, 'Bilal Khan').locator('[data-account]')).toHaveText('Guest')
    await expect(rowFor(page, 'Omar Farooq')).toContainText('Never')

    // Search by name
    await page.getByLabel('Search customers').fill('ayesha')
    await expect(page).toHaveURL(/q=ayesha/)
    await expect(rows(page)).toHaveCount(1)
    await expect(rowFor(page, 'Ayesha Malik')).toBeVisible()
    await expect(page.getByText('1 customer matches your filters')).toBeVisible()

    // Search by phone, typed the local way
    await page.getByLabel('Search customers').fill('0321-4567890')
    await expect(rowFor(page, 'Bilal Khan')).toBeVisible()
    await expect(rows(page)).toHaveCount(1)
    expect(api.calls.at(-1)?.path).toContain('q=3214567890')

    // Search by email
    await page.getByLabel('Search customers').fill('zainab.q@')
    await expect(rowFor(page, 'Zainab Qureshi')).toBeVisible()
    await expect(rows(page)).toHaveCount(1)

    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(rows(page)).toHaveCount(6)
    await expect(page).toHaveURL(/\/customers$/)

    // Account filter
    await page.getByLabel('Account', { exact: true }).selectOption({ label: 'Has an account' })
    await expect(page).toHaveURL(/hasAccount=true/)
    await expect(rows(page)).toHaveCount(3)
    await page.getByLabel('Account', { exact: true }).selectOption({ label: 'Guests only' })
    await expect(page).toHaveURL(/hasAccount=false/)
    await expect(rows(page)).toHaveCount(3)
    await expect(rowFor(page, 'Bilal Khan')).toBeVisible()
    await expect(rowFor(page, 'Sara Ahmed')).toBeHidden()
    expect(api.calls.at(-1)?.path).toContain('hasAccount=false')

    // Sort
    await page.getByLabel('Sort customers').selectOption({ label: 'Name A–Z' })
    await expect(page).toHaveURL(/sort=name%3Aasc|sort=name:asc/)
    await expect.poll(() => names(page)).toEqual(['Bilal Khan', 'Hamza Tariq', 'Omar Farooq'])
    await page.getByLabel('Sort customers').selectOption({ label: 'Most orders' })
    await expect.poll(() => names(page)).toEqual(['Hamza Tariq', 'Bilal Khan', 'Omar Farooq'])

    // Reload keeps all of it
    await page.reload()
    await expect(page.getByLabel('Account', { exact: true })).toHaveValue('false')
    await expect(page.getByLabel('Sort customers')).toHaveValue('orderCount:desc')
    await expect.poll(() => names(page)).toEqual(['Hamza Tariq', 'Bilal Khan', 'Omar Farooq'])

    // Back to the default sort drops it from the URL
    await page.getByLabel('Sort customers').selectOption({ label: 'Top spenders' })
    await expect(page).not.toHaveURL(/sort=/)
  })

  test('nothing matches → empty state', async ({ page }) => {
    await mockReturnsApi(page, createReturnsState('STAFF'))
    await page.goto('/customers?q=nobody-here')
    await expect(page.getByText('No customers match')).toBeVisible()
    await expect(page.getByText('0 customers match your filters')).toBeVisible()
  })

  test('clicking a row opens the customer', async ({ page }) => {
    await mockReturnsApi(page, createReturnsState('ACCOUNTANT'))
    await page.goto('/customers')
    await rowFor(page, 'Zainab Qureshi').click()
    await expect(page).toHaveURL(/\/customers\/cus-zainab$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Zainab Qureshi' })).toBeVisible()
  })
})

test.describe('customer detail (mocked API)', () => {
  test('profile, stats, addresses, orders and quick actions', async ({ page }) => {
    const state = createReturnsState('OWNER')
    await mockReturnsApi(page, state)
    const sara = state.customers.find((c) => c.id === 'cus-sara')!
    await page.goto('/customers/cus-sara')
    await expect(page.getByRole('heading', { level: 1, name: 'Sara Ahmed' })).toBeVisible()

    const profile = page.getByRole('region', { name: 'Profile' })
    await expect(profile.locator('[data-account]')).toHaveText('Account')
    await expect(profile.locator('[data-verified]')).toHaveText('Email verified')
    await expect(profile).toContainText('0300 1234567')
    await expect(profile).toContainText('sara.ahmed@example.pk')
    await expect(profile).toContainText('Customer since')

    // Stats come from the API (cancelled orders excluded there)
    await expect(page.getByTestId('stat-orders')).toHaveText(String(sara.orderCount))
    await expect(page.getByTestId('stat-spent')).toHaveText(`Rs ${(sara.totalSpent / 100).toLocaleString('en-US')}`)
    await expect(page.getByTestId('stat-average')).toHaveText(`Rs ${(sara.averageOrder / 100).toLocaleString('en-US')}`)

    await expect(page.getByTestId('customer-address')).toHaveCount(2)
    await expect(page.getByTestId('customer-address').first()).toContainText('DHA Phase 5')
    await expect(page.getByTestId('customer-address').first()).toContainText('Lahore, Punjab 54000')

    const contact = page.getByRole('group', { name: 'Contact' })
    await expect(contact.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+923001234567')
    await expect(contact.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', 'https://wa.me/923001234567')
    await expect(contact.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('target', '_blank')
    await expect(contact.getByRole('link', { name: 'Email' })).toHaveAttribute('href', 'mailto:sara.ahmed@example.pk')

    const orders = page.getByRole('table', { name: 'Customer orders' })
    await expect(orders.getByRole('row').filter({ has: page.getByRole('cell') })).toHaveCount(sara.orders.length)
    const first = sara.orders[0]!
    const link = orders.getByRole('link', { name: first.number })
    await expect(link).toHaveAttribute('href', `/orders/${first.id}`)
    await expect(orders.getByRole('row', { name: `Open order ${first.number}` })).toContainText('return open')
    // Orders pages belong to another module: only check that the link leads there
    await page.route('**/orders/**', (route) =>
      route.request().resourceType() === 'document' ? route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Order</h1>' }) : route.fallback(),
    )
    await link.click()
    await expect(page).toHaveURL(new RegExp(`/orders/${first.id}$`))
  })

  test('guest without email: Guest badge, email action disabled, no verified badge', async ({ page }) => {
    await mockReturnsApi(page, createReturnsState('STAFF'))
    await page.goto('/customers/cus-bilal')
    const profile = page.getByRole('region', { name: 'Profile' })
    await expect(profile.locator('[data-account]')).toHaveText('Guest')
    await expect(profile.locator('[data-verified]')).toHaveCount(0)
    await expect(profile).toContainText('No email')
    const contact = page.getByRole('group', { name: 'Contact' })
    await expect(contact.getByRole('link', { name: 'Email' })).toHaveCount(0)
    await expect(contact.getByText('Email')).toHaveAttribute('aria-disabled', 'true')
    await expect(contact.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', 'https://wa.me/923214567890')
  })

  test('customer without orders', async ({ page }) => {
    await mockReturnsApi(page, createReturnsState('OWNER'))
    await page.goto('/customers/cus-omar')
    await expect(page.getByText('No orders yet').first()).toBeVisible()
    await expect(page.getByTestId('stat-orders')).toHaveText('0')
    await expect(page.getByTestId('stat-average')).toHaveText('Rs 0')
  })

  test('unknown customer id', async ({ page }) => {
    await mockReturnsApi(page, createReturnsState('OWNER'))
    await page.goto('/customers/nope')
    await expect(page.getByText('This customer doesn’t exist.')).toBeVisible()
  })
})

test.describe('customers at 390 px', () => {
  test.use({ viewport: PHONE })

  test('list and detail fit the phone width', async ({ page }) => {
    await mockReturnsApi(page, createReturnsState('OWNER'))
    await page.goto('/customers')
    await expect(rowFor(page, 'Sara Ahmed')).toBeVisible()
    await expectNoHorizontalScroll(page)
    await page.goto('/customers/cus-ayesha')
    await expect(page.getByRole('heading', { level: 1, name: 'Ayesha Malik' })).toBeVisible()
    await expectNoHorizontalScroll(page)
    await expect(page.getByRole('group', { name: 'Contact' }).getByRole('link', { name: 'WhatsApp' })).toBeVisible()
  })
})
