import { expect, test, type Locator, type Page } from '@playwright/test'
import { db, disconnectDb } from './db'
import { USERS } from './fixtures'
import { signIn } from './helpers'
import { seedCatalog, type SeededCatalog } from './inventory-helpers'
import {
  deleteOrdersOf,
  deliverOrder,
  phase4Blocker,
  placeOrder,
  randomPhone,
  requestReturn,
  returnStep,
  type RealOrder,
} from './returns-helpers'

/**
 * Returns against the real API (noctis-api/dist on noctis_test): a delivered order is placed through
 * POST /checkout and moved to DELIVERED as the owner, then the shopper's return goes through the screens.
 * Skips itself, with the reason, until the backend has the phase 4 routes. UI-only cases are in returns.spec.ts.
 */

let catalog: SeededCatalog | undefined
let blocker: string | null = null
const customerIds = new Set<string>()

test.beforeAll(async () => {
  blocker = await phase4Blocker(['/checkout', '/returns', '/returns/x/approve'], ['/returns', '/customers'], ['Order', 'ReturnRequest', 'Customer'])
  if (blocker) return
  catalog = await seedCatalog(
    [
      { suffix: 'R1', name: '16GB / 512GB', stock: 10 },
      { suffix: 'R2', name: '32GB / 1TB', stock: 10 },
    ],
    'Returns',
  )
})

test.afterAll(async () => {
  if (!blocker) {
    await deleteOrdersOf([...customerIds])
    await catalog?.cleanup()
  }
  await disconnectDb()
})

test.beforeEach(() => {
  test.skip(Boolean(blocker), blocker ?? '')
})

const v = (i: number) => catalog!.variants[i]!
const badge = (page: Page) => page.getByRole('heading', { level: 1 }).locator('..').locator('[data-status]')

async function fillMoney(field: Locator, rupees: string) {
  await field.click()
  await field.fill(rupees)
}

/** Delivered order of R1 × 2 and R2 × 1, with a return request for one of each. */
async function deliveredOrderWithReturn(page: Page, label: string): Promise<{ order: RealOrder; returnId: string }> {
  const order = await placeOrder(
    page,
    [
      { variantId: v(0).id, quantity: 2 },
      { variantId: v(1).id, quantity: 1 },
    ],
    { name: `E2E ${catalog!.run} ${label}`, phone: randomPhone() },
  )
  customerIds.add(order.customerId)
  await signIn(page, USERS.owner)
  await deliverOrder(page, order.id)
  const items = order.items.map((i) => ({ orderItemId: i.id, quantity: 1 }))
  const returnId = await requestReturn(page, order, items, 'One laptop has a dead pixel and the other arrived with a dented lid.')
  return { order, returnId }
}

const stockOf = async (variantId: string) => ((await db().variant.findUniqueOrThrow({ where: { id: variantId } })) as { stock: number }).stock

test.describe('returns (real API)', () => {
  test('STAFF: approve → receive with one item kept out → refund; statuses and stock', async ({ page }) => {
    const { order, returnId } = await deliveredOrderWithReturn(page, 'Happy')
    expect(await stockOf(v(0).id)).toBe(8)
    expect(await stockOf(v(1).id)).toBe(9)

    await signIn(page, USERS.staff)
    await page.goto(`/returns?q=${order.number}`)
    const row = page.getByRole('row', { name: `Open return for ${order.number}` })
    await expect(row).toBeVisible()
    await row.click()
    await expect(page.getByRole('heading', { level: 1, name: `Return for ${order.number}` })).toBeVisible()
    await expect(badge(page)).toHaveText('Requested')
    await expect(page.getByTestId('return-item')).toHaveCount(2)

    await page.getByRole('button', { name: 'Approve' }).click()
    await page.getByRole('dialog', { name: 'Approve this return?' }).getByRole('button', { name: 'Approve return' }).click()
    await expect(badge(page)).toHaveText('Approved')

    await page.getByRole('button', { name: 'Mark as received' }).click()
    const receive = page.getByRole('dialog', { name: 'Receive the returned items' })
    await receive.getByTestId('receive-item').filter({ hasText: v(1).sku }).getByRole('switch').click()
    await expect(receive.getByTestId('receive-summary')).toContainText('+1 back in stock · 1 kept out')
    await receive.getByRole('button', { name: 'Mark as received' }).click()
    await expect(badge(page)).toHaveText('Received')

    // R1 came back (8 → 9); the damaged R2 stays at 9
    await expect.poll(() => stockOf(v(0).id)).toBe(9)
    expect(await stockOf(v(1).id)).toBe(9)
    await page.goto(`/inventory?q=${catalog!.run}`)
    const inv = (sku: string) => page.getByRole('table', { name: 'Inventory' }).getByRole('row').filter({ hasText: sku })
    await expect(inv(v(0).sku).locator('[data-stock-state]')).toContainText('9')
    await expect(inv(v(1).sku).locator('[data-stock-state]')).toContainText('9')

    await page.goto(`/returns/${returnId}`)
    await page.getByRole('button', { name: 'Record refund' }).click()
    const refund = page.getByRole('dialog', { name: 'Record the refund' })
    const suggested = order.items.reduce((s, i) => s + i.unitPrice, 0)
    await expect(refund.getByLabel('Amount refunded')).toHaveValue((suggested / 100).toLocaleString('en-US'))
    await refund.getByLabel('How it was refunded').fill('Refunded by bank transfer')
    await refund.getByRole('button', { name: 'Record refund' }).click()
    await expect(badge(page)).toHaveText('Refunded')

    const stored = await db().returnRequest.findUniqueOrThrow({ where: { id: returnId }, include: { items: true } })
    expect(stored.status).toBe('REFUNDED')
    expect(stored.refundAmount).toBe(suggested)
    expect(stored.items.map((i: { restock: boolean }) => i.restock).sort()).toEqual([false, true])
    // One R1 is still with the customer: a partial return leaves the order delivered
    expect((await db().order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('DELIVERED')

    await page.goto(`/returns?status=REFUNDED&q=${order.number}`)
    await expect(page.getByRole('row', { name: `Open return for ${order.number}` })).toBeVisible()
  })

  test('MANAGER rejects a requested return', async ({ page }) => {
    const { order, returnId } = await deliveredOrderWithReturn(page, 'Reject')
    await signIn(page, USERS.manager)
    await page.goto(`/returns/${returnId}`)
    await page.getByRole('button', { name: 'Reject' }).click()
    const dialog = page.getByRole('dialog', { name: 'Reject this return?' })
    await dialog.getByLabel('Why it was rejected (optional)').fill('Lid dent is cosmetic and was in the photos')
    await dialog.getByRole('button', { name: 'Reject return' }).click()
    await expect(badge(page)).toHaveText('Rejected')
    await expect(page.getByRole('group', { name: 'Return actions' })).toHaveCount(0)
    const stored = await db().returnRequest.findUniqueOrThrow({ where: { id: returnId } })
    expect(stored.status).toBe('REJECTED')
    expect(stored.resolvedAt).not.toBeNull()
    await page.goto(`/returns?status=REJECTED&q=${order.number}`)
    await expect(page.getByRole('row', { name: `Open return for ${order.number}` })).toBeVisible()
  })

  test('REFUND_TOO_HIGH shows on the amount field', async ({ page }) => {
    const { returnId } = await deliveredOrderWithReturn(page, 'TooHigh')
    expect((await returnStep(page, returnId, 'approve')).status()).toBe(200)
    const ret = (await (await page.request.get(`/api/returns/${returnId}`)).json()) as { items: { id: string }[] }
    expect((await returnStep(page, returnId, 'receive', { items: ret.items.map((i) => ({ returnItemId: i.id, restock: true })) })).status()).toBe(200)

    await page.goto(`/returns/${returnId}`)
    await page.getByRole('button', { name: 'Record refund' }).click()
    const dialog = page.getByRole('dialog', { name: 'Record the refund' })
    await fillMoney(dialog.getByLabel('Amount refunded'), '99000000')
    await dialog.getByRole('button', { name: 'Record refund' }).click()
    await expect(dialog.getByLabel('Amount refunded')).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog).toBeVisible()
    await expect(badge(page)).toHaveText('Received')
    expect((await db().returnRequest.findUniqueOrThrow({ where: { id: returnId } })).status).toBe('RECEIVED')
  })

  test('BAD_STATUS race: approved elsewhere while the page was open', async ({ page }) => {
    const { returnId } = await deliveredOrderWithReturn(page, 'Race')
    await signIn(page, USERS.staff)
    await page.goto(`/returns/${returnId}`)
    await expect(badge(page)).toHaveText('Requested')
    // Another admin (same API, other tab) approves first
    expect((await returnStep(page, returnId, 'approve')).status()).toBe(200)
    await page.getByRole('button', { name: 'Approve' }).click()
    await page.getByRole('dialog', { name: 'Approve this return?' }).getByRole('button', { name: 'Approve return' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Someone else has already handled this step' })).toBeVisible()
    await expect(badge(page)).toHaveText('Approved')
    await expect(page.getByRole('button', { name: 'Mark as received' })).toBeVisible()
  })

  test('ACCOUNTANT: read-only screens, and the API refuses the write', async ({ page }) => {
    const { order, returnId } = await deliveredOrderWithReturn(page, 'Accountant')
    await signIn(page, USERS.accountant)
    await page.goto(`/returns?status=all&q=${order.number}`)
    await expect(page.getByRole('row', { name: `Open return for ${order.number}` })).toBeVisible()
    await page.goto(`/returns/${returnId}`)
    await expect(page.getByTestId('read-only')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0)
    expect((await returnStep(page, returnId, 'approve')).status()).toBe(403)
  })

  test('tabs count the statuses; search by order number and phone', async ({ page }) => {
    const { order } = await deliveredOrderWithReturn(page, 'Tabs')
    await page.goto('/returns')
    const requested = page.getByRole('tab', { name: /^Requested\b/ })
    await expect(requested).toHaveAttribute('aria-selected', 'true')
    const count = Number(await requested.getAttribute('data-count'))
    expect(count).toBeGreaterThanOrEqual(1)
    await page.getByLabel('Search returns').fill(order.number)
    await expect(page.getByRole('row', { name: `Open return for ${order.number}` })).toBeVisible()
    await expect(requested).toHaveAttribute('data-count', '1')
    await page.getByLabel('Search returns').fill(order.phone)
    await expect(page.getByRole('row', { name: `Open return for ${order.number}` })).toBeVisible()
  })
})
