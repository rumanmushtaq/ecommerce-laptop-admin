import { expect, test, type Page } from '@playwright/test'
import { formatPKR } from '../src/shared'
import { db, disconnectDb } from './db'
import { USERS } from './fixtures'
import { CSRF, signIn } from './helpers'
import { seedCatalog, type SeededCatalog } from './inventory-helpers'
import { checkoutOrder, cleanupOrders, insertOrder, ordersApiBlocker, uniquePhone } from './orders-helpers'

/**
 * Admin orders against the real API (noctis-api/dist on noctis_test). Skips itself, with the reason, until the
 * backend has the phase 4 orders routes. Orders come from the real POST /checkout (rate limited, so used twice)
 * or are inserted like checkout does (orders-helpers insertOrder). UI-only cases are in orders.spec.ts.
 */

let catalog: SeededCatalog | undefined
let blocker: string | null = null
const phones: string[] = []

test.beforeAll(async () => {
  blocker = await ordersApiBlocker()
  if (blocker) return
  catalog = await seedCatalog(
    [
      { suffix: 'O1', name: '16GB / 512GB', stock: 20, costPrice: 200_000_00 },
      { suffix: 'O2', name: '32GB / 1TB', stock: 10, costPrice: 220_000_00 },
    ],
    'Orders',
  )
})

test.afterAll(async () => {
  if (phones.length) await cleanupOrders(phones)
  await catalog?.cleanup()
  await disconnectDb()
})

test.beforeEach(() => {
  test.skip(Boolean(blocker), blocker ?? '')
})

const v = (i: number) => catalog!.variants[i]!
const actions = (page: Page) => page.getByRole('group', { name: 'Order actions' })
const shopper = (name: string) => {
  const phone = uniquePhone()
  phones.push(phone)
  return { name: `E2E ${catalog!.run} ${name}`, phone }
}
const stockOf = async (id: string) => ((await db().variant.findUniqueOrThrow({ where: { id } })) as { stock: number }).stock

async function step(page: Page, button: string, dialogTitle: string | RegExp, confirm: string) {
  await actions(page).getByRole('button', { name: button, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: dialogTitle })
  await dialog.getByRole('button', { name: confirm, exact: true }).click()
  await expect(dialog).toBeHidden()
}

test.describe('orders (real API)', () => {
  test('OWNER: checkout order shows in the list (search, tab count) and walks PENDING → DELIVERED, then paid', async ({ page }) => {
    await signIn(page, USERS.owner)
    const who = shopper('Walk')
    const order = await checkoutOrder(page, [{ variantId: v(0).id, quantity: 1 }], who)
    expect(order.number).toMatch(/^NX-\d{5,}$/)

    // List: search by SKU, then by phone; the pending tab counts it
    await page.goto(`/orders?q=${encodeURIComponent(v(0).sku)}`)
    const row = page.getByRole('table', { name: 'Orders' }).getByRole('row').filter({ hasText: order.number })
    await expect(row).toContainText(who.name)
    await expect(row.locator('[data-status="PENDING"]')).toBeVisible()
    await expect(row).toContainText(formatPKR(order.total))
    await page.getByRole('tab', { name: /^Pending/ }).click()
    await expect(page.getByRole('tab', { name: /^Pending/ }).getByTestId('tab-count')).toHaveText('1')
    await expect(row).toBeVisible()
    await page.goto(`/orders?q=${who.phone.slice(-7)}&status=DELIVERED`)
    await expect(page.getByText('No orders match')).toBeVisible()

    await page.goto(`/orders?q=${encodeURIComponent(order.number)}`)
    await row.click()
    await expect(page).toHaveURL(`/orders/${order.id}`)
    await expect(page.getByRole('heading', { name: order.number, level: 1 })).toBeVisible()
    await expect(page.getByTestId('order-profit')).toBeVisible()

    await step(page, 'Confirm order', `Confirm ${order.number}?`, 'Confirm order')
    await expect(page.locator('[data-status="CONFIRMED"]')).toBeVisible()
    await step(page, 'Mark packed', `Mark ${order.number} as packed?`, 'Mark packed')
    await expect(page.locator('[data-status="PACKED"]')).toBeVisible()

    // API refuses SHIPPED without courier and tracking number too
    const bare = await page.request.post(`/api/orders/${order.id}/status`, { headers: CSRF, data: { status: 'SHIPPED' } })
    expect(bare.status()).toBe(400)

    await actions(page).getByRole('button', { name: 'Ship…' }).click()
    const ship = page.getByRole('dialog', { name: `Ship ${order.number}` })
    await ship.getByRole('button', { name: 'Mark shipped' }).click()
    await expect(ship.getByText('Choose the courier')).toBeVisible()
    await ship.getByLabel('Courier', { exact: true }).selectOption('Leopards')
    await ship.getByLabel('Tracking number').fill('LP-778899')
    await ship.getByRole('button', { name: 'Mark shipped' }).click()
    await expect(ship).toBeHidden()
    await expect(page.locator('[data-status="SHIPPED"]')).toBeVisible()
    await expect(page.getByTestId('tracking-number')).toHaveText('LP-778899')

    await step(page, 'Out for delivery', `Mark ${order.number} as out for delivery?`, 'Out for delivery')
    await step(page, 'Mark delivered', `Mark ${order.number} as delivered?`, 'Mark delivered')
    await expect(page.locator('[data-status="DELIVERED"]')).toBeVisible()
    await actions(page).getByRole('button', { name: 'Payment received' }).click()
    await page.getByRole('dialog', { name: /^Payment received/ }).getByRole('button', { name: 'Mark as paid' }).click()
    await expect(page.locator('[data-payment="PAID"]')).toBeVisible()
    await expect(actions(page).getByRole('button')).toHaveCount(0)

    const stored = await db().order.findUniqueOrThrow({ where: { id: order.id }, include: { events: true } })
    expect(stored).toMatchObject({ status: 'DELIVERED', paymentStatus: 'PAID', courier: 'Leopards', trackingNumber: 'LP-778899' })
    expect(stored.events.map((e: { status: string }) => e.status)).toEqual(
      expect.arrayContaining(['PENDING', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']),
    )

    // Illegal moves and a second payment are refused
    const back = await page.request.post(`/api/orders/${order.id}/status`, { headers: CSRF, data: { status: 'CANCELLED', note: 'too late' } })
    expect(back.status()).toBe(409)
    expect(((await back.json()) as { code: string }).code).toBe('BAD_TRANSITION')
    const again = await page.request.post(`/api/orders/${order.id}/payment`, { headers: CSRF, data: { status: 'PAID' } })
    expect(again.status()).toBe(409)
    expect(((await again.json()) as { code: string }).code).toBe('BAD_PAYMENT')
  })

  test('MANAGER: cancel puts the units back in stock (checked through the inventory API)', async ({ page }) => {
    await signIn(page, USERS.manager)
    const before = await stockOf(v(1).id)
    const order = await checkoutOrder(page, [{ variantId: v(1).id, quantity: 2 }], shopper('Cancel'))
    expect(await stockOf(v(1).id)).toBe(before - 2)

    // Payment can't be recorded before shipping
    const early = await page.request.post(`/api/orders/${order.id}/payment`, { headers: CSRF, data: { status: 'PAID' } })
    expect(early.status()).toBe(409)

    await page.goto(`/orders/${order.id}`)
    await expect(actions(page).getByRole('button', { name: 'Payment received' })).toHaveCount(0)
    await actions(page).getByRole('button', { name: 'Cancel order' }).click()
    const dialog = page.getByRole('dialog', { name: `Cancel ${order.number}?` })
    await expect(dialog.getByRole('note')).toContainText('2 units go back into stock')
    await dialog.getByLabel('Reason').fill('Customer ordered twice by mistake')
    await dialog.getByRole('button', { name: 'Cancel order' }).click()
    await expect(page.locator('[data-status="CANCELLED"]')).toBeVisible()
    await expect(actions(page).getByRole('button')).toHaveCount(0)

    const inv = await page.request.get(`/api/inventory?q=${encodeURIComponent(v(1).sku)}`)
    const rows = ((await inv.json()) as { items: { variantId: string; stock: number }[] }).items
    expect(rows.find((r) => r.variantId === v(1).id)?.stock).toBe(before)
    const moves = await db().stockMovement.findMany({ where: { orderId: order.id }, orderBy: { createdAt: 'asc' } })
    expect(moves.map((m: { type: string; quantity: number }) => [m.type, m.quantity])).toEqual([
      ['SALE', -2],
      ['CANCEL_RESTOCK', 2],
    ])
  })

  test('BAD_TRANSITION: two tabs, the stale one gets a calm message and the current state', async ({ context }) => {
    const pageA = await context.newPage()
    await signIn(pageA, USERS.owner)
    const order = await insertOrder([{ id: v(0).id, quantity: 1 }], shopper('Race'))
    const pageB = await context.newPage()
    await pageA.goto(`/orders/${order.id}`)
    await pageB.goto(`/orders/${order.id}`)
    await expect(pageB.locator('[data-status="PENDING"]')).toBeVisible()
    await step(pageA, 'Confirm order', `Confirm ${order.number}?`, 'Confirm order')
    await expect(pageA.locator('[data-status="CONFIRMED"]')).toBeVisible()

    await step(pageB, 'Confirm order', `Confirm ${order.number}?`, 'Confirm order')
    await expect(pageB.getByRole('status').filter({ hasText: /Someone else changed this order/ })).toBeVisible()
    await expect(pageB.locator('[data-status="CONFIRMED"]')).toBeVisible()
    await expect(actions(pageB).getByRole('button')).toHaveText(['Cancel order', 'Mark packed'])
    const confirms = await db().orderEvent.count({ where: { orderId: order.id, status: 'CONFIRMED' } })
    expect(confirms, 'only one confirm was saved').toBe(1)
  })

  test('STAFF: notes internal and customer-visible; no profit or unit cost in the page or the API', async ({ page }) => {
    await signIn(page, USERS.staff)
    const order = await insertOrder([{ id: v(0).id, quantity: 1 }], shopper('Notes'))
    const api = (await (await page.request.get(`/api/orders/${order.id}`)).json()) as { profit?: number; items: { unitCost?: number }[] }
    expect(api.profit).toBeUndefined()
    expect(api.items[0]!.unitCost).toBeUndefined()

    await page.goto(`/orders/${order.id}`)
    await expect(page.getByTestId('order-profit')).toHaveCount(0)
    await expect(page.getByTestId('item-cost')).toHaveCount(0)
    const form = page.getByRole('form', { name: 'Add a note' })
    await form.getByLabel('Add a note').fill('Internal: verify CNIC on delivery')
    await form.getByRole('button', { name: 'Add note' }).click()
    await expect(page.getByTestId('event').filter({ hasText: 'verify CNIC' }).locator('[data-visibility="internal"]')).toBeVisible()
    await form.getByLabel('Add a note').fill('We will call you before delivery')
    await form.getByRole('switch', { name: 'Customer can see this note' }).click()
    await form.getByRole('button', { name: 'Add note' }).click()
    await expect(page.getByTestId('event').filter({ hasText: 'call you before' }).locator('[data-visibility="customer"]')).toBeVisible()

    const notes = await db().orderEvent.findMany({ where: { orderId: order.id, note: { not: null } }, orderBy: { createdAt: 'asc' } })
    const mine = notes.filter((n: { note: string }) => n.note !== 'Order placed')
    expect(mine.map((n: { note: string; visibleToCustomer: boolean; userId: string | null }) => [n.note, n.visibleToCustomer, Boolean(n.userId)])).toEqual([
      ['Internal: verify CNIC on delivery', false, true],
      ['We will call you before delivery', true, true],
    ])
  })

  test('ACCOUNTANT: read only (no steps, no notes, API refuses writes) and sees profit; invoice prints', async ({ page }) => {
    await signIn(page, USERS.accountant)
    const order = await insertOrder(
      [
        { id: v(0).id, quantity: 1 },
        { id: v(1).id, quantity: 1 },
      ],
      shopper('Accountant'),
    )
    await page.goto(`/orders/${order.id}`)
    await expect(page.getByText('View only')).toBeVisible()
    await expect(actions(page).getByRole('button')).toHaveCount(0)
    await expect(page.getByRole('form', { name: 'Add a note' })).toHaveCount(0)
    await expect(page.getByTestId('order-profit')).toContainText(formatPKR(2 * 300_000_00 - 200_000_00 - 220_000_00))
    const write = await page.request.post(`/api/orders/${order.id}/status`, { headers: CSRF, data: { status: 'CONFIRMED' } })
    expect(write.status()).toBe(403)

    await actions(page).getByRole('link', { name: 'Invoice' }).click()
    const invoice = page.getByRole('article', { name: `Invoice ${order.number}` })
    await expect(invoice.getByTestId('invoice-line')).toHaveCount(2)
    await expect(invoice.getByTestId('invoice-total')).toHaveText(formatPKR(order.total))
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('#main')).toBeHidden()
    await expect(invoice).toBeVisible()
  })
})
