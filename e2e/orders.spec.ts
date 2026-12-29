import { expect, test, type Page } from '@playwright/test'
import { formatPKR, type OrderDetail } from '../src/shared'
import {
  addOrder,
  createOrdersState,
  expectNoHorizontalScroll,
  iso,
  mockOrdersApi,
  PHONE,
  seedVariety,
  type MockOrders,
} from './orders-helpers'

/**
 * Orders list, detail, status changes, notes, payment and invoice against the in-memory API in
 * orders-helpers.ts (page.route / context.route). Real-API flows are in orders-api.spec.ts.
 */

const CONFLICT = /Someone else changed this order a moment ago/
const table = (page: Page) => page.getByRole('table', { name: 'Orders' })
const row = (page: Page, text: string) => table(page).getByRole('row').filter({ hasText: text })
const actions = (page: Page) => page.getByRole('group', { name: 'Order actions' })
const tab = (page: Page, name: string) => page.getByRole('tab', { name: new RegExp(`^${name}\\b`) })
const listCalls = (calls: { method: string; path: string }[]) => calls.filter((c) => c.method === 'GET' && c.path.startsWith('/orders?'))

async function step(page: Page, button: string, dialogTitle: string | RegExp, confirm: string) {
  await actions(page).getByRole('button', { name: button, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: dialogTitle })
  await dialog.getByRole('button', { name: confirm, exact: true }).click()
  await expect(dialog).toBeHidden()
}

test.describe('orders list (mocked API)', () => {
  test('status tabs with counts; a tab filters the table and lives in the URL', async ({ page }) => {
    const state = createOrdersState('OWNER')
    seedVariety(state)
    const api = await mockOrdersApi(page, state)
    await page.goto('/orders')
    await expect(page.getByRole('heading', { name: 'Orders', level: 1 })).toBeVisible()
    await expect(page.getByText('14 orders', { exact: true })).toBeVisible()
    await expect(tab(page, 'All').getByTestId('tab-count')).toHaveText('14')
    await expect(tab(page, 'Pending').getByTestId('tab-count')).toHaveText('2')
    await expect(tab(page, 'Delivered').getByTestId('tab-count')).toHaveText('4')
    await expect(tab(page, 'Returned').getByTestId('tab-count')).toHaveText('1')
    await expect(tab(page, 'All')).toHaveAttribute('aria-selected', 'true')

    const first = state.orders[0]!
    const r = row(page, first.number)
    await expect(r).toContainText(first.customer.name)
    await expect(r).toContainText('0300 1000001')
    await expect(r).toContainText('Lahore')
    await expect(r).toContainText(formatPKR(first.total))
    await expect(r.locator('[data-status="PENDING"]')).toBeVisible()
    await expect(r.locator('[data-payment="UNPAID"]')).toHaveText('COD · Unpaid')
    await expect(row(page, state.orders[9]!.number).getByTestId('return-flag')).toBeVisible()

    await tab(page, 'Pending').click()
    await expect(page).toHaveURL(/\/orders\?status=PENDING$/)
    await expect(tab(page, 'Pending')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByText('2 pending orders', { exact: true })).toBeVisible()
    await expect(table(page).locator('[role="row"][aria-label^="Open"]')).toHaveCount(2)
    await expect(table(page).locator('[data-status]:not([data-status="PENDING"])')).toHaveCount(0)
    expect(listCalls(api.calls).at(-1)!.path).toContain('status=PENDING')

    // Counts don't depend on the selected tab
    await expect(tab(page, 'All').getByTestId('tab-count')).toHaveText('14')

    // A shared link opens the same tab
    await page.goto('/orders?status=SHIPPED')
    await expect(tab(page, 'Shipped')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByText('2 shipped orders', { exact: true })).toBeVisible()

    // Empty tab
    await tab(page, 'Packed').click()
    await expect(page.getByText('1 packed order', { exact: true })).toBeVisible()
    state.orders = state.orders.filter((o) => o.status !== 'PACKED')
    await page.reload()
    await expect(page.getByText('No packed orders')).toBeVisible()
  })

  test('search, payment, date range and "has return" go to the API and the URL, survive a reload, and clear', async ({ page }) => {
    const state = createOrdersState('OWNER')
    seedVariety(state)
    const api = await mockOrdersApi(page, state)
    await page.goto('/orders')
    await expect(table(page).locator('[role="row"][aria-label^="Open"]')).toHaveCount(14)

    // Search by SKU
    await page.getByRole('searchbox', { name: 'Search orders' }).fill('nx-titan')
    await expect(page).toHaveURL(/q=nx-titan/)
    await expect(table(page).locator('[role="row"][aria-label^="Open"]')).toHaveCount(3)
    await expect(page.getByText('3 orders match your filters')).toBeVisible()
    expect(listCalls(api.calls).at(-1)!.path).toContain('q=nx-titan')

    // Search by phone
    await page.getByRole('searchbox', { name: 'Search orders' }).fill('1000005')
    await expect(page).toHaveURL(/q=1000005/)
    await expect(table(page).locator('[role="row"][aria-label^="Open"]')).toHaveCount(1)
    await expect(page.getByText('1 order matches your filters')).toBeVisible()
    await page.getByRole('button', { name: 'Clear search' }).click()
    await expect(page).not.toHaveURL(/q=/)

    // Payment filter
    await page.getByLabel('Payment').selectOption('PAID')
    await expect(page).toHaveURL(/payment=PAID/)
    const paid = state.orders.filter((o) => o.paymentStatus === 'PAID').length
    await expect(table(page).locator('[role="row"][aria-label^="Open"]')).toHaveCount(paid)
    expect(listCalls(api.calls).at(-1)!.path).toContain('paymentStatus=PAID')
    await page.getByLabel('Payment').selectOption('')

    // Has return
    await page.getByRole('button', { name: 'Has return' }).click()
    await expect(page).toHaveURL(/hasReturn=1/)
    await expect(page.getByRole('button', { name: 'Has return' })).toHaveAttribute('aria-pressed', 'true')
    await expect(table(page).locator('[role="row"][aria-label^="Open"]')).toHaveCount(1)
    expect(listCalls(api.calls).at(-1)!.path).toContain('hasReturn=true')
    await page.getByRole('button', { name: 'Has return' }).click()
    await expect(page).not.toHaveURL(/hasReturn/)

    // Date range: today only
    const today = new Date().toISOString().slice(0, 10)
    await page.getByLabel('From').fill(today)
    await page.getByLabel('To').fill(today)
    await expect(page).toHaveURL(new RegExp(`from=${today}.*to=${today}`))
    const todays = state.orders.filter((o) => o.createdAt.slice(0, 10) === today).length
    await expect(table(page).locator('[role="row"][aria-label^="Open"]')).toHaveCount(todays)
    expect(listCalls(api.calls).at(-1)!.path).toContain(`from=${today}`)

    // Sort
    await page.getByLabel('Sort').selectOption('total:desc')
    await expect(page).toHaveURL(/sort=total%3Adesc/)
    expect(listCalls(api.calls).at(-1)!.path).toContain('sort=total%3Adesc')

    // Reload keeps everything
    await page.reload()
    await expect(page.getByLabel('From')).toHaveValue(today)
    await expect(page.getByLabel('Sort')).toHaveValue('total:desc')

    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(page).toHaveURL(/\/orders\?sort=total%3Adesc$/)
    await expect(page.getByLabel('From')).toHaveValue('')
  })

  test('edge: unknown status and a reversed date range in the URL are read sensibly', async ({ page }) => {
    const state = createOrdersState('OWNER')
    seedVariety(state)
    const api = await mockOrdersApi(page, state)
    await page.goto('/orders?status=SHIPPING&from=2026-12-31&to=2026-01-01&payment=SOMETIMES')
    await expect(tab(page, 'All')).toHaveAttribute('aria-selected', 'true')
    await expect(table(page).getByRole('row').nth(1)).toBeVisible()
    const path = listCalls(api.calls).at(-1)!.path
    expect(path).not.toContain('status=')
    expect(path).not.toContain('paymentStatus=')
    expect(path).toContain('from=2026-01-01')
    expect(path).toContain('to=2026-12-31')
  })

  test('infinite paging loads the next page on scroll; a row opens the order', async ({ page }) => {
    const state = createOrdersState('OWNER')
    for (let i = 0; i < 120; i++) addOrder(state, { minutesAgo: i * 10 })
    const api = await mockOrdersApi(page, state)
    await page.goto('/orders')
    await expect(page.getByText('120 orders', { exact: true })).toBeVisible()
    expect(listCalls(api.calls).map((c) => new URL(c.path, 'http://x').searchParams.get('page'))).toEqual(['1'])

    const scrollToEnd = () =>
      page.evaluate(() => {
        const box = document.querySelector('[role="table"][aria-label="Orders"]')!.parentElement!
        box.scrollTop = box.scrollHeight
      })
    await scrollToEnd()
    await expect.poll(() => listCalls(api.calls).some((c) => c.path.includes('page=2'))).toBe(true)
    await expect(table(page)).toHaveAttribute('aria-rowcount', '101')
    await scrollToEnd()
    await expect(table(page)).toHaveAttribute('aria-rowcount', '121')
    await scrollToEnd()
    await page.waitForTimeout(300)
    expect(listCalls(api.calls).filter((c) => c.path.includes('page=4')), 'no page past the end').toHaveLength(0)

    await page.evaluate(() => {
      document.querySelector('[role="table"][aria-label="Orders"]')!.parentElement!.scrollTop = 0
    })
    await row(page, state.orders[0]!.number).click()
    await expect(page).toHaveURL(`/orders/${state.orders[0]!.id}`)
    await expect(page.getByRole('heading', { name: state.orders[0]!.number })).toBeVisible()
  })

  test('auto-refresh every 60 s adds new orders without blanking the table', async ({ page }) => {
    await page.clock.install()
    const state = createOrdersState('OWNER')
    seedVariety(state)
    const api = await mockOrdersApi(page, state)
    await page.goto('/orders')
    await expect(table(page).locator('[role="row"][aria-label^="Open"]')).toHaveCount(14)
    const before = listCalls(api.calls).length

    const fresh = addOrder(state, { minutesAgo: 0, customer: { name: 'Brand New Buyer' } })
    let blanked = false
    await page.exposeFunction('__blank', () => (blanked = true))
    await page.evaluate(() => {
      const t = document.querySelector('[role="table"][aria-label="Orders"]')!
      new MutationObserver(() => {
        if (!t.querySelector('[role="row"][aria-label^="Open"]')) (window as unknown as { __blank(): void }).__blank()
      }).observe(t, { childList: true, subtree: true })
    })
    await page.clock.fastForward('01:01')
    await expect(row(page, fresh.number)).toContainText('Brand New Buyer')
    expect(listCalls(api.calls).length).toBeGreaterThan(before)
    expect(blanked, 'rows stayed on screen during the refresh').toBe(false)
    await expect(tab(page, 'All').getByTestId('tab-count')).toHaveText('15')
  })

  test('negative: list API error shows Retry, which recovers', async ({ page }) => {
    const state = createOrdersState('OWNER')
    seedVariety(state)
    const api = await mockOrdersApi(page, state)
    let fail = true
    api.override(async (req, route, url) => {
      if (fail && req.method() === 'GET' && url.pathname === '/api/orders') {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, code: 'INTERNAL', message: 'Database is waking up' }) })
        return true
      }
      return false
    })
    await page.goto('/orders')
    await expect(page.locator('#main').getByRole('alert')).toContainText('Database is waking up', { timeout: 10_000 })
    fail = false
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(table(page).locator('[role="row"][aria-label^="Open"]')).toHaveCount(14)
  })
})

test.describe('order detail (mocked API)', () => {
  function oneOrder(role: MockOrders['role'], seed: Parameters<typeof addOrder>[1] = {}) {
    const state = createOrdersState(role)
    const order = addOrder(state, {
      customer: { name: 'Ali Raza', phone: '+923001234567', email: 'ali@example.pk', orderCount: 3, hasAccount: true },
      items: [
        { productName: 'Aura 14', variantName: 'Obsidian · 16GB · 512GB', sku: 'NX-AURA14-16-512', unitPrice: 289_999_00, unitCost: 182_500_00, quantity: 2, variantId: 'var-aura' },
        { productName: 'Vega 27 Display', variantName: 'Matte · 4K', sku: 'NX-VEGA27-MATTE', unitPrice: 139_000_00, unitCost: 96_500_00, quantity: 1, variantId: 'var-vega' },
      ],
      discount: 10_000_00,
      discountCode: 'EID10',
      shippingFee: 0,
      customerNote: 'Please call before coming',
      ...seed,
    })
    return { state, order }
  }

  test('happy path: PENDING → CONFIRMED → PACKED → SHIPPED (courier + tracking) → OUT_FOR_DELIVERY → DELIVERED, then payment received', async ({ page }) => {
    const { state, order } = oneOrder('OWNER')
    const api = await mockOrdersApi(page, state)
    await page.goto(`/orders/${order.id}`)
    await expect(page.getByRole('heading', { name: order.number, level: 1 })).toBeVisible()
    await expect(page.locator('[data-status="PENDING"]')).toBeVisible()
    await expect(page.locator('[data-payment="UNPAID"]')).toBeVisible()

    // Panels
    await expect(page.getByTestId('order-item')).toHaveCount(2)
    await expect(page.getByTestId('order-item').first()).toContainText('NX-AURA14-16-512')
    await expect(page.getByTestId('line-total').first()).toHaveText('Rs 579,998')
    await expect(page.getByRole('status', { name: 'Order total' })).toHaveText(formatPKR(order.total))
    await expect(page.getByLabel('Totals')).toContainText('EID10')
    await expect(page.getByLabel('Totals')).toContainText('Free')
    await expect(page.getByRole('link', { name: 'Ali Raza' })).toHaveAttribute('href', `/customers/${order.customer.id}`)
    await expect(page.getByTestId('customer-orders')).toHaveText('3 orders in total')
    await expect(page.getByText('Has account')).toBeVisible()
    await expect(page.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', 'https://wa.me/923001234567')
    await expect(page.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+923001234567')
    await expect(page.getByText('Please call before coming')).toBeVisible()
    await expect(page.getByText('Not shipped yet.')).toBeVisible()

    // Only legal next steps; Payment received not offered before shipping
    await expect(actions(page).getByRole('button')).toHaveText(['Cancel order', 'Confirm order'])

    await step(page, 'Confirm order', `Confirm ${order.number}?`, 'Confirm order')
    await expect(page.locator('[data-status="CONFIRMED"]')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: `${order.number} is now confirmed.` })).toBeVisible()
    await expect(actions(page).getByRole('button')).toHaveText(['Cancel order', 'Mark packed'])

    await step(page, 'Mark packed', `Mark ${order.number} as packed?`, 'Mark packed')
    await expect(page.locator('[data-status="PACKED"]')).toBeVisible()

    // Ship: courier and tracking number required
    await actions(page).getByRole('button', { name: 'Ship…' }).click()
    const ship = page.getByRole('dialog', { name: `Ship ${order.number}` })
    await ship.getByRole('button', { name: 'Mark shipped' }).click()
    await expect(ship.getByText('Choose the courier')).toBeVisible()
    await expect(ship.getByText('Enter the tracking number')).toBeVisible()
    expect(api.calls.filter((c) => c.method === 'POST' && (c.body as { status?: string })?.status === 'SHIPPED')).toHaveLength(0)
    await ship.getByLabel('Courier', { exact: true }).selectOption('TCS')
    await ship.getByRole('button', { name: 'Mark shipped' }).click()
    await expect(ship.getByText('Choose the courier')).toBeHidden()
    await expect(ship.getByText('Enter the tracking number')).toBeVisible()
    await ship.getByLabel('Tracking number').fill(' 7731 2290 4410 ')
    await ship.getByLabel('Note (optional)').fill('Fragile, two boxes')
    await ship.getByRole('button', { name: 'Mark shipped' }).click()
    await expect(ship).toBeHidden()
    await expect(page.locator('[data-status="SHIPPED"]')).toBeVisible()
    expect(api.calls.findLast((c) => c.method === 'POST')).toMatchObject({
      path: `/orders/${order.id}/status`,
      body: { status: 'SHIPPED', courier: 'TCS', trackingNumber: '7731 2290 4410', note: 'Fragile, two boxes', visibleToCustomer: true },
    })
    await expect(page.getByTestId('courier')).toHaveText('TCS')
    await expect(page.getByTestId('tracking-number')).toHaveText('7731 2290 4410')
    await expect(actions(page).getByRole('button')).toHaveText(['Payment received', 'Out for delivery', 'Mark delivered'])

    await step(page, 'Out for delivery', `Mark ${order.number} as out for delivery?`, 'Out for delivery')
    await expect(page.locator('[data-status="OUT_FOR_DELIVERY"]')).toBeVisible()
    await step(page, 'Mark delivered', `Mark ${order.number} as delivered?`, 'Mark delivered')
    await expect(page.locator('[data-status="DELIVERED"]')).toBeVisible()

    await actions(page).getByRole('button', { name: 'Payment received' }).click()
    const pay = page.getByRole('dialog', { name: `Payment received for ${order.number}?` })
    await expect(pay).toContainText(formatPKR(order.total))
    await pay.getByRole('button', { name: 'Mark as paid' }).click()
    await expect(pay).toBeHidden()
    await expect(page.locator('[data-payment="PAID"]')).toBeVisible()
    expect(api.calls.findLast((c) => c.method === 'POST')).toMatchObject({ path: `/orders/${order.id}/payment`, body: { status: 'PAID' } })

    // Nothing left to do but print
    await expect(actions(page).getByRole('button')).toHaveCount(0)
    await expect(actions(page).getByRole('link', { name: 'Invoice' })).toBeVisible()
    const events = page.getByTestId('event')
    await expect(events.first()).toContainText('Delivered')
    await expect(events.filter({ hasText: 'Shipped' })).toContainText('Fragile, two boxes')
    await expect(events.filter({ hasText: 'Order placed' }).last()).toContainText('Customer ·')

    // The list shows the new status without a refetch blanking it
    await page.getByRole('link', { name: 'Orders', exact: true }).first().click()
    await expect(row(page, order.number).locator('[data-status="DELIVERED"]')).toBeVisible()
    await expect(row(page, order.number).locator('[data-payment="PAID"]')).toBeVisible()
  })

  test('ship with an "Other" courier', async ({ page }) => {
    const { state, order } = oneOrder('STAFF', { status: 'PACKED' })
    const api = await mockOrdersApi(page, state)
    await page.goto(`/orders/${order.id}`)
    await actions(page).getByRole('button', { name: 'Ship…' }).click()
    const ship = page.getByRole('dialog', { name: `Ship ${order.number}` })
    await ship.getByLabel('Courier', { exact: true }).selectOption('__other')
    await ship.getByLabel('Tracking number').fill('RX-55')
    await ship.getByRole('button', { name: 'Mark shipped' }).click()
    await expect(ship.getByText('Choose the courier')).toBeVisible()
    await ship.getByLabel('Courier name').fill('Rider Express')
    await ship.getByRole('button', { name: 'Mark shipped' }).click()
    await expect(ship).toBeHidden()
    expect(api.calls.findLast((c) => c.method === 'POST')?.body).toMatchObject({ courier: 'Rider Express', trackingNumber: 'RX-55' })
    await expect(page.getByTestId('courier')).toHaveText('Rider Express')
  })

  test('cancel needs a reason, warns that stock goes back, and puts the units back', async ({ page }) => {
    const { state, order } = oneOrder('MANAGER', { status: 'CONFIRMED' })
    const api = await mockOrdersApi(page, state)
    const stockBefore = { ...state.stock }
    await page.goto(`/orders/${order.id}`)
    await actions(page).getByRole('button', { name: 'Cancel order' }).click()
    const dialog = page.getByRole('dialog', { name: `Cancel ${order.number}?` })
    await expect(dialog.getByRole('note')).toContainText("This can't be undone.")
    await expect(dialog.getByRole('note')).toContainText('3 units go back into stock and the EID10 promo use is given back')

    // Keep order closes without a call
    await dialog.getByRole('button', { name: 'Keep order' }).click()
    await expect(dialog).toBeHidden()
    await actions(page).getByRole('button', { name: 'Cancel order' }).click()
    await dialog.getByRole('button', { name: 'Cancel order' }).click()
    await expect(dialog.getByText('Say why the order is cancelled')).toBeVisible()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)

    await dialog.getByLabel('Reason').fill('Customer asked to cancel on the phone')
    await dialog.getByRole('button', { name: 'Cancel order' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.locator('[data-status="CANCELLED"]')).toBeVisible()
    await expect(actions(page).getByRole('button')).toHaveCount(0)
    expect(state.stock['var-aura']).toBe(stockBefore['var-aura']! + 2)
    expect(state.stock['var-vega']).toBe(stockBefore['var-vega']! + 1)
    await expect(page.getByTestId('event').first()).toContainText('Customer asked to cancel on the phone')
  })

  test('illegal steps are hidden: shipped can’t be cancelled, delivered/cancelled/returned have no steps, allowedNext narrows the buttons', async ({ page }) => {
    const state = createOrdersState('OWNER')
    const shipped = addOrder(state, { status: 'SHIPPED' })
    const delivered = addOrder(state, { status: 'DELIVERED' })
    const cancelled = addOrder(state, { status: 'CANCELLED' })
    const returned = addOrder(state, { status: 'RETURNED' })
    const narrowed = addOrder(state, { status: 'PENDING', allowedNext: ['CANCELLED'] })
    await mockOrdersApi(page, state)

    await page.goto(`/orders/${shipped.id}`)
    await expect(actions(page).getByRole('button')).toHaveText(['Payment received', 'Out for delivery', 'Mark delivered'])
    await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0)
    for (const o of [delivered, cancelled, returned]) {
      await page.goto(`/orders/${o.id}`)
      await expect(page.locator(`[data-status="${o.status}"]`)).toBeVisible()
      await expect(actions(page).getByRole('button'), `${o.status} has no steps`).toHaveCount(0)
    }
    await page.goto(`/orders/${narrowed.id}`)
    await expect(actions(page).getByRole('button')).toHaveText(['Cancel order'])
  })

  test('negative: BAD_TRANSITION race in two tabs shows a calm message and the current state', async ({ context }) => {
    const { state, order } = oneOrder('OWNER')
    await mockOrdersApi(context, state)
    const tabA = await context.newPage()
    const tabB = await context.newPage()
    await tabA.goto(`/orders/${order.id}`)
    await tabB.goto(`/orders/${order.id}`)
    await expect(tabB.locator('[data-status="PENDING"]')).toBeVisible()

    await step(tabA, 'Confirm order', `Confirm ${order.number}?`, 'Confirm order')
    await expect(tabA.locator('[data-status="CONFIRMED"]')).toBeVisible()

    // Tab B still shows PENDING and tries the same step: the API refuses it (CONFIRMED → CONFIRMED)
    await expect(tabB.locator('[data-status="PENDING"]')).toBeVisible()
    await tabB.getByRole('group', { name: 'Order actions' }).getByRole('button', { name: 'Confirm order' }).click()
    const dialog = tabB.getByRole('dialog', { name: `Confirm ${order.number}?` })
    await dialog.getByRole('button', { name: 'Confirm order' }).click()
    await expect(dialog).toBeHidden()
    await expect(tabB.getByRole('status').filter({ hasText: CONFLICT })).toBeVisible()
    await expect(tabB.locator('#main').getByRole('alert'), 'no error, only the calm notice').toHaveCount(0)
    await expect(tabB.locator('[data-status="CONFIRMED"]')).toBeVisible()
    await expect(tabB.getByRole('group', { name: 'Order actions' }).getByRole('button')).toHaveText(['Cancel order', 'Mark packed'])
    expect(state.orders[0]!.events.filter((e) => e.status === 'CONFIRMED'), 'only one confirm').toHaveLength(1)
  })

  test('negative: BAD_PAYMENT (already recorded elsewhere) refreshes the order', async ({ page }) => {
    const { state, order } = oneOrder('OWNER', { status: 'DELIVERED', paymentStatus: 'UNPAID' })
    await mockOrdersApi(page, state)
    await page.goto(`/orders/${order.id}`)
    await actions(page).getByRole('button', { name: 'Payment received' }).click()
    state.orders[0]!.paymentStatus = 'PAID'
    await page.getByRole('dialog', { name: /^Payment received/ }).getByRole('button', { name: 'Mark as paid' }).click()
    await expect(page.getByRole('status').filter({ hasText: CONFLICT })).toBeVisible()
    await expect(page.locator('[data-payment="PAID"]')).toBeVisible()
    await expect(actions(page).getByRole('button', { name: 'Payment received' })).toHaveCount(0)
  })

  test('payment received is offered only for unpaid orders that have shipped', async ({ page }) => {
    const state = createOrdersState('OWNER')
    const cases: [Partial<OrderDetail>, boolean][] = [
      [{ status: 'PENDING', paymentStatus: 'UNPAID' }, false],
      [{ status: 'PACKED', paymentStatus: 'UNPAID' }, false],
      [{ status: 'SHIPPED', paymentStatus: 'UNPAID' }, true],
      [{ status: 'OUT_FOR_DELIVERY', paymentStatus: 'UNPAID' }, true],
      [{ status: 'DELIVERED', paymentStatus: 'PAID' }, false],
      [{ status: 'CANCELLED', paymentStatus: 'UNPAID' }, false],
    ]
    const orders = cases.map(([seed]) => addOrder(state, { status: seed.status, paymentStatus: seed.paymentStatus }))
    await mockOrdersApi(page, state)
    for (const [i, [seed, offered]] of cases.entries()) {
      await page.goto(`/orders/${orders[i]!.id}`)
      await expect(page.locator(`[data-status="${seed.status}"]`)).toBeVisible()
      await expect(actions(page).getByRole('button', { name: 'Payment received' }), `${seed.status}/${seed.paymentStatus}`).toHaveCount(offered ? 1 : 0)
    }
  })

  test('notes: internal by default, customer-visible when switched on; empty note is refused', async ({ page }) => {
    const { state, order } = oneOrder('STAFF')
    const api = await mockOrdersApi(page, state)
    await page.goto(`/orders/${order.id}`)
    const form = page.getByRole('form', { name: 'Add a note' })
    await form.getByRole('button', { name: 'Add note' }).click()
    await expect(form.getByText('Write the note first')).toBeVisible()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)

    await form.getByLabel('Add a note').fill('Called, customer wants evening delivery')
    await form.getByRole('button', { name: 'Add note' }).click()
    const internal = page.getByTestId('event').filter({ hasText: 'evening delivery' })
    await expect(internal.locator('[data-visibility="internal"]')).toHaveText('Internal')
    await expect(internal).toContainText('Bilal Staff')
    await expect(form.getByLabel('Add a note')).toHaveValue('')
    expect(api.calls.findLast((c) => c.method === 'POST')).toMatchObject({ path: `/orders/${order.id}/notes`, body: { visibleToCustomer: false } })

    await form.getByLabel('Add a note').fill('Your laptop is being checked by our team')
    await form.getByRole('switch', { name: 'Customer can see this note' }).click()
    await form.getByRole('button', { name: 'Add note' }).click()
    const visible = page.getByTestId('event').filter({ hasText: 'being checked' })
    await expect(visible.locator('[data-visibility="customer"]')).toHaveText('Customer can see')
    await expect(form.getByRole('switch', { name: 'Customer can see this note' })).toHaveAttribute('aria-checked', 'false')
  })

  test('ACCOUNTANT: read only (no steps, no notes) and sees cost and profit', async ({ page }) => {
    const { state, order } = oneOrder('ACCOUNTANT', { status: 'SHIPPED' })
    await mockOrdersApi(page, state)
    await page.goto(`/orders/${order.id}`)
    await expect(page.getByText('View only')).toBeVisible()
    await expect(actions(page).getByRole('button')).toHaveCount(0)
    await expect(actions(page).getByRole('link', { name: 'Invoice' })).toBeVisible()
    await expect(page.getByRole('form', { name: 'Add a note' })).toHaveCount(0)
    await expect(page.getByTestId('order-profit')).toContainText(formatPKR(order.profit!))
    await expect(page.getByTestId('item-cost').first()).toContainText('Cost Rs 182,500')
  })

  for (const role of ['STAFF', 'MANAGER'] as const) {
    test(`${role}: can act but sees no unit cost or profit`, async ({ page }) => {
      const { state, order } = oneOrder(role)
      await mockOrdersApi(page, state)
      await page.goto(`/orders/${order.id}`)
      await expect(actions(page).getByRole('button', { name: 'Confirm order' })).toBeVisible()
      await expect(page.getByTestId('order-item')).toHaveCount(2)
      await expect(page.getByTestId('order-profit')).toHaveCount(0)
      await expect(page.getByTestId('item-cost')).toHaveCount(0)
      await expect(page.getByText('Profit')).toHaveCount(0)
    })
  }

  test('negative: unknown order shows a not-found message', async ({ page }) => {
    await mockOrdersApi(page, createOrdersState('OWNER'))
    await page.goto('/orders/does-not-exist')
    await expect(page.getByRole('alert').filter({ hasText: 'This order doesn’t exist' })).toBeVisible()
    await page.goto('/orders/does-not-exist/invoice')
    await expect(page.getByRole('alert').filter({ hasText: 'This order doesn’t exist' })).toBeVisible()
  })

  test('returns on the order link to the returns page; returned quantities show on items', async ({ page }) => {
    const state = createOrdersState('OWNER')
    const order = addOrder(state, {
      status: 'DELIVERED',
      items: [{ sku: 'NX-HALO13-16-512', quantity: 2, returnedQuantity: 1 }],
      returns: [{ id: 'ret-77', status: 'REFUNDED', refundAmount: 150_000_00, createdAt: iso() }],
    })
    await mockOrdersApi(page, state)
    await page.goto(`/orders/${order.id}`)
    await expect(page.getByTestId('returned-qty')).toHaveText('1 returned')
    const link = page.getByRole('region', { name: 'Returns' }).getByRole('link')
    await expect(link).toHaveAttribute('href', '/returns/ret-77')
    await expect(link).toContainText('Refunded Rs 150,000')
  })
})

test.describe('invoice (mocked API)', () => {
  test('renders a clean invoice, prints only the invoice', async ({ page }) => {
    const state = createOrdersState('STAFF')
    const order = addOrder(state, {
      status: 'SHIPPED',
      customer: { name: 'Fatima Noor', phone: '+923211234567', email: 'fatima@example.pk' },
      city: 'Karachi',
      province: 'Sindh',
      items: [
        { productName: 'Aura 16 Pro', variantName: 'Graphite · 32GB · 1TB', sku: 'NX-AURA16-32-1T', unitPrice: 459_000_00, quantity: 1 },
        { productName: 'Vega 27 Display', variantName: 'Matte · 4K', sku: 'NX-VEGA27-MATTE', unitPrice: 139_000_00, quantity: 2 },
      ],
      discount: 20_000_00,
      discountCode: 'NOCTIS20',
      shippingFee: 500_00,
    })
    await mockOrdersApi(page, state)
    await page.goto(`/orders/${order.id}`)
    await actions(page).getByRole('link', { name: 'Invoice' }).click()
    await expect(page).toHaveURL(`/orders/${order.id}/invoice`)
    const invoice = page.getByRole('article', { name: `Invoice ${order.number}` })
    await expect(invoice.getByRole('heading', { name: 'Invoice' })).toBeVisible()
    await expect(invoice.getByTestId('invoice-number')).toHaveText(order.number)
    await expect(invoice.getByRole('img', { name: 'Elite IT Traders' })).toBeVisible()
    await expect(invoice).toContainText('Fatima Noor')
    await expect(invoice).toContainText('Karachi, Sindh')
    await expect(invoice.getByTestId('invoice-line')).toHaveCount(2)
    await expect(invoice.getByTestId('invoice-line').nth(1)).toContainText('Rs 278,000')
    await expect(invoice).toContainText('Discount (NOCTIS20)')
    await expect(invoice.getByTestId('invoice-total')).toHaveText(formatPKR(order.total))
    await expect(invoice).toContainText('Cash on delivery')
    await expect(invoice).toContainText('Thank you for shopping with Elite IT Traders.')
    await expect(invoice).not.toContainText('Cost')
    await expect(invoice).not.toContainText('Profit')

    // Print button
    await page.evaluate(() => {
      const w = window as unknown as { printed: number }
      w.printed = 0
      window.print = () => void (w.printed += 1)
    })
    await page.getByRole('button', { name: 'Print' }).click()
    expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1)

    // Print styles: no app chrome, no toolbar, invoice on white
    await expect(page.locator('#main')).toBeAttached()
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('#main')).toBeHidden()
    await expect(page.getByRole('toolbar', { name: 'Invoice' })).toBeHidden()
    await expect(invoice).toBeVisible()
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(255, 255, 255)')
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.nx-invoice')!).position)).toBe('static')
    const pdf = await page.pdf({ format: 'A4' })
    expect(pdf.byteLength).toBeGreaterThan(5_000)
    await page.emulateMedia({ media: 'screen' })
    await expect(page.getByRole('toolbar', { name: 'Invoice' })).toBeVisible()

    await page.getByRole('link', { name: 'Back to order' }).click()
    await expect(page).toHaveURL(`/orders/${order.id}`)
  })
})

test.describe('phone width 390 px (mocked API)', () => {
  test.use({ viewport: PHONE })

  test('list, detail, ship dialog and invoice fit without sideways scrolling', async ({ page }) => {
    const state = createOrdersState('OWNER')
    seedVariety(state)
    const packed = state.orders.find((o) => o.status === 'PACKED')!
    await mockOrdersApi(page, state)
    await page.goto('/orders')
    await expect(table(page).getByRole('row').nth(1)).toBeVisible()
    await expectNoHorizontalScroll(page)

    await page.goto(`/orders/${packed.id}`)
    await expect(page.getByRole('heading', { name: packed.number })).toBeVisible()
    await expectNoHorizontalScroll(page)

    await actions(page).getByRole('button', { name: 'Ship…' }).click()
    const ship = page.getByRole('dialog', { name: `Ship ${packed.number}` })
    await expect(ship.getByLabel('Tracking number')).toBeVisible()
    const box = await ship.boundingBox()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE.width)
    await expectNoHorizontalScroll(page)
    await page.keyboard.press('Escape')

    await page.goto(`/orders/${packed.id}/invoice`)
    await expect(page.getByTestId('invoice-total')).toBeVisible()
    await expectNoHorizontalScroll(page)
    const overflow = await page.evaluate(() => {
      const el = document.querySelector('.nx-invoice')!
      return el.scrollWidth - el.clientWidth
    })
    expect(overflow, 'invoice scrolls sideways').toBeLessThanOrEqual(0)
  })
})
