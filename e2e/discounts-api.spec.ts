import { expect, test, type Page } from '@playwright/test'
import { db, disconnectDb, tableExists } from './db'
import { API_NOT_BUILT, apiBuilt } from './env'
import { USERS } from './fixtures'
import { apiHasRoute, CSRF, signIn } from './helpers'
import { seedCatalog, type SeededCatalog } from './inventory-helpers'
import { apiHasGetRoute, deleteOrdersOf, randomPhone } from './returns-helpers'

/**
 * Discount codes against the real API (noctis-api/dist on noctis_test). Codes made on the screen are proved
 * at the checkout (POST /checkout/quote with promoCode), and a code an order used can only be deactivated.
 * Skips itself, with the reason, until the backend has the phase 5 routes. UI-only cases are in discounts.spec.ts.
 */

let catalog: SeededCatalog | undefined
let blocker: string | null = null
const run = `E2E${Date.now().toString(36).toUpperCase()}`
const customerIds = new Set<string>()

async function phase5Blocker(): Promise<string | null> {
  if (!apiBuilt) return API_NOT_BUILT
  if (!(await apiHasRoute('/discounts'))) return 'API has no POST /discounts yet (noctis-api/dist not rebuilt with phase 5)'
  if (!(await apiHasGetRoute('/discounts'))) return 'API has no GET /discounts yet (noctis-api/dist not rebuilt with phase 5)'
  if (!(await tableExists('DiscountCode'))) return 'table "DiscountCode" does not exist in noctis_test yet'
  return null
}

test.beforeAll(async () => {
  blocker = await phase5Blocker()
  if (blocker) return
  catalog = await seedCatalog([{ suffix: 'D1', name: '16GB / 512GB', stock: 20 }], 'Discounts')
})

test.afterAll(async () => {
  if (!blocker) {
    await deleteOrdersOf([...customerIds])
    await db().$executeRawUnsafe(`DELETE FROM "DiscountCode" WHERE "code" LIKE $1`, `${run}%`)
    await catalog?.cleanup()
  }
  await disconnectDb()
})

test.beforeEach(() => {
  test.skip(Boolean(blocker), blocker ?? '')
})

const table = (page: Page) => page.getByRole('table', { name: 'Discount codes' })
const rowFor = (page: Page, code: string) => table(page).getByRole('row').filter({ has: page.getByText(code, { exact: true }) })
const line = () => [{ variantId: catalog!.variants[0]!.id, quantity: 1 }]

interface Quote {
  subtotal: number
  discount: number
  shippingFee: number
  total: number
  promo: { code: string; description: string } | null
}

/** Checkout quote with a promo code (public route, any session). */
async function quote(page: Page, promoCode: string) {
  const res = await page.request.post('/api/checkout/quote', { headers: CSRF, data: { lines: line(), promoCode } })
  return { status: res.status(), body: (await res.json()) as Quote & { code?: string; fields?: Record<string, string> } }
}

/** Places a real order with the code, so the code has usedCount 1 and an order. */
async function orderWith(page: Page, promoCode: string) {
  const q = await quote(page, promoCode)
  expect(q.status, JSON.stringify(q.body)).toBe(200)
  const res = await page.request.post('/api/checkout', {
    headers: CSRF,
    data: {
      name: `E2E ${run} shopper`,
      phone: randomPhone(),
      address: 'House 12, Street 4, DHA Phase 5',
      city: 'Lahore',
      province: 'Punjab',
      lines: line(),
      promoCode,
      expectedTotal: q.body.total,
    },
  })
  expect(res.status(), `checkout: ${await res.text()}`).toBe(201)
  const { number } = (await res.json()) as { number: string }
  const order = await db().order.findUniqueOrThrow({ where: { number } })
  customerIds.add(order.customerId)
  return order as { id: string; discountTotal: number }
}

async function createViaApi(page: Page, code: string, extra: Record<string, unknown> = {}) {
  const res = await page.request.post('/api/discounts', { headers: CSRF, data: { code, type: 'PERCENT', value: 5, ...extra } })
  expect(res.status(), await res.text()).toBe(201)
  return (await res.json()) as { id: string }
}

async function openDiscounts(page: Page) {
  await page.goto('/discounts')
  await expect(page.getByRole('heading', { level: 1, name: 'Discount codes' })).toBeVisible()
}

test.describe('discount codes (real API)', () => {
  test('OWNER: create on screen → works at checkout; deactivate → checkout refuses; delete an unused code', async ({ page }) => {
    await signIn(page, USERS.owner)
    await openDiscounts(page)
    const code = `${run}A`
    await page.getByRole('button', { name: 'New code' }).click()
    const dialog = page.getByRole('dialog', { name: 'New discount code' })
    await dialog.getByLabel('Code', { exact: true }).fill(code.toLowerCase())
    await dialog.getByLabel('Percent off').fill('10')
    await dialog.getByLabel('Maximum uses (optional)').fill('25')
    await dialog.getByRole('button', { name: 'Create code' }).click()
    await expect(dialog).toBeHidden()
    await expect(rowFor(page, code).locator('[data-state]')).toHaveText('Active')
    await expect(rowFor(page, code).getByTestId('uses')).toHaveText('0 / 25')

    const rows: { type: string; value: number; maxUses: number; active: boolean }[] = await db().$queryRawUnsafe(
      `SELECT "type"::text, "value", "maxUses", "active" FROM "DiscountCode" WHERE "code" = $1`,
      code,
    )
    expect(rows).toEqual([{ type: 'PERCENT', value: 10, maxUses: 25, active: true }])

    // The code works at checkout: 10% of Rs 300,000
    const ok = await quote(page, code.toLowerCase())
    expect(ok.status, JSON.stringify(ok.body)).toBe(200)
    expect(ok.body.subtotal).toBe(300_000_00)
    expect(ok.body.discount).toBe(30_000_00)
    expect(ok.body.promo?.code).toBe(code)
    expect(ok.body.total).toBe(ok.body.subtotal - ok.body.discount + ok.body.shippingFee)

    // Deactivated on screen → the checkout says no
    await rowFor(page, code).getByRole('button', { name: `Deactivate ${code}` }).click()
    await expect(rowFor(page, code).locator('[data-state]')).toHaveText('Inactive')
    const off = await quote(page, code)
    expect(off.status).toBe(400)
    expect(off.body.code).toBe('INVALID_PROMO')

    // Unused, so it can be deleted
    await rowFor(page, code).getByRole('button', { name: `Delete ${code}` }).click()
    const del = page.getByRole('dialog', { name: `Delete ${code}?` })
    await del.getByRole('button', { name: 'Delete code' }).click()
    await expect(del).toBeHidden()
    await expect(rowFor(page, code)).toBeHidden()
    const left: unknown[] = await db().$queryRawUnsafe(`SELECT 1 FROM "DiscountCode" WHERE "code" = $1`, code)
    expect(left).toHaveLength(0)
  })

  test('MANAGER: fixed code with a minimum; scheduled code is refused until it starts; CODE_TAKEN on the code field', async ({ page }) => {
    await signIn(page, USERS.manager)
    await openDiscounts(page)
    const fixed = `${run}B`
    await page.getByRole('button', { name: 'New code' }).click()
    const dialog = page.getByRole('dialog', { name: 'New discount code' })
    await dialog.getByLabel('Code', { exact: true }).fill(fixed)
    await dialog.getByRole('radio', { name: 'Fixed amount' }).click()
    await dialog.getByLabel('Amount off').click()
    await dialog.getByLabel('Amount off').fill('5000')
    await dialog.getByLabel('Minimum order').click()
    await dialog.getByLabel('Minimum order').fill('250000')
    await dialog.getByRole('button', { name: 'Create code' }).click()
    await expect(dialog).toBeHidden()
    await expect(rowFor(page, fixed)).toContainText('Rs 5,000 off orders of Rs 250,000 or more')
    const q = await quote(page, fixed)
    expect(q.status, JSON.stringify(q.body)).toBe(200)
    expect(q.body.discount).toBe(5_000_00)

    // Starts tomorrow: listed as scheduled, refused at checkout today
    const later = `${run}C`
    const tomorrow = new Date(Date.now() + 86_400_000 + 5 * 3_600_000).toISOString().slice(0, 16)
    await page.getByRole('button', { name: 'New code' }).click()
    await dialog.getByLabel('Code', { exact: true }).fill(later)
    await dialog.getByLabel('Percent off').fill('8')
    await dialog.getByLabel('Starts', { exact: true }).fill(tomorrow)
    await dialog.getByRole('button', { name: 'Create code' }).click()
    await expect(dialog).toBeHidden()
    await expect(rowFor(page, later).locator('[data-state]')).toHaveText('Scheduled')
    const early = await quote(page, later)
    expect(early.status).toBe(400)
    expect(early.body.code).toBe('INVALID_PROMO')

    // Same code again → CODE_TAKEN under the field
    await page.getByRole('button', { name: 'New code' }).click()
    await dialog.getByLabel('Code', { exact: true }).fill(fixed.toLowerCase())
    await dialog.getByLabel('Percent off').fill('5')
    await dialog.getByRole('button', { name: 'Create code' }).click()
    await expect(dialog.getByLabel('Code', { exact: true })).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByRole('alert').first()).toBeVisible()
    await expect(dialog).toBeVisible()
  })

  test('a code an order used: locked on edit, CODE_LOCKED from the API, delete offers deactivate (IN_USE)', async ({ page }) => {
    await signIn(page, USERS.owner)
    const used = `${run}D`
    const { id } = await createViaApi(page, used, { value: 15 })
    const order = await orderWith(page, used)
    expect(order.discountTotal).toBe(45_000_00)

    // The API refuses a code change on a used code
    const locked = await page.request.patch(`/api/discounts/${id}`, { headers: CSRF, data: { code: `${used}X`, type: 'PERCENT', value: 15 } })
    expect(locked.status()).toBe(409)
    expect(((await locked.json()) as { code: string }).code).toBe('CODE_LOCKED')

    await openDiscounts(page)
    await page.getByLabel('Search codes').fill(used)
    const row = rowFor(page, used)
    await expect(row.getByTestId('uses')).toHaveText('1 / ∞')
    await expect(row).toContainText('Rs 45,000')

    await row.getByRole('button', { name: `Edit ${used}` }).click()
    const edit = page.getByRole('dialog', { name: `Edit ${used}` })
    await expect(edit.getByLabel('Code', { exact: true })).toBeDisabled()
    await expect(edit.getByText("Used 1 time, so the code and type can't change.")).toBeVisible()
    await edit.getByRole('button', { name: 'Cancel' }).click()

    // The list says it was used, so the dialog offers deactivation; the API agrees (IN_USE)
    const direct = await page.request.delete(`/api/discounts/${id}`, { headers: CSRF })
    expect(direct.status()).toBe(409)
    expect(((await direct.json()) as { code: string }).code).toBe('IN_USE')
    await row.getByRole('button', { name: `Delete ${used}` }).click()
    const del = page.getByRole('dialog', { name: `Delete ${used}?` })
    await expect(del).toContainText(`${used} was used on 1 order`)
    await del.getByRole('button', { name: 'Deactivate instead' }).click()
    await expect(del).toBeHidden()
    await expect(row.locator('[data-state]')).toHaveText('Inactive')
    const rows: { active: boolean }[] = await db().$queryRawUnsafe(`SELECT "active" FROM "DiscountCode" WHERE "id" = $1`, id)
    expect(rows[0]?.active).toBe(false)
  })

  for (const user of [USERS.accountant, USERS.staff]) {
    test(`${user.role}: forbidden page, and the API answers 403`, async ({ page }) => {
      await signIn(page, user)
      await page.goto('/discounts')
      await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
      const res = await page.request.get('/api/discounts')
      expect(res.status()).toBe(403)
    })
  }
})
