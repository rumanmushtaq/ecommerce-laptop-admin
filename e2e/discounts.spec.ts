import { expect, test, type Locator, type Page } from '@playwright/test'
import type { Role } from '../src/shared'
import { createDiscountsState, discountByCode, mockDiscountsApi, type DiscountsMockState } from './discounts-helpers'

/**
 * Discount codes screen against the in-memory API in discounts-helpers.ts (page.route).
 * Real-API flows are in discounts-api.spec.ts.
 */

const table = (page: Page) => page.getByRole('table', { name: 'Discount codes' })
const rowFor = (page: Page, code: string) => table(page).getByRole('row').filter({ has: page.getByText(code, { exact: true }) })
const tab = (page: Page, name: string) => page.getByRole('tab', { name: new RegExp(`^${name}\\b`) })
const newDialog = (page: Page) => page.getByRole('dialog', { name: 'New discount code' })

/** "2027-01-02T23:59" for a datetime-local input, `days` from now in Karachi time. */
const karachiInput = (days: number, time = '23:59') => `${new Date(Date.now() + days * 86_400_000 + 5 * 3_600_000).toISOString().slice(0, 10)}T${time}`

async function openList(page: Page, role: Role = 'OWNER', state?: DiscountsMockState) {
  const api = await mockDiscountsApi(page, state ?? createDiscountsState(role))
  await page.goto('/discounts')
  await expect(page.getByRole('heading', { level: 1, name: 'Discount codes' })).toBeVisible()
  await expect(rowFor(page, 'NIGHTSALE')).toBeVisible()
  return api
}

/** MoneyField swaps "5,000" for "5000" on focus; click first so fill() replaces the whole value. */
async function fillMoney(field: Locator, rupees: string) {
  await field.click()
  await field.fill(rupees)
}

const writes = (api: { calls: { method: string }[] }) => api.calls.filter((c) => c.method !== 'GET')

test.describe('discount codes list (mocked API)', () => {
  test('state tabs with counts, row contents, URL-driven tabs and search by code', async ({ page }) => {
    const api = await openList(page)
    for (const [name, count] of [['All', 7], ['Active', 3], ['Scheduled', 1], ['Expired', 1], ['Used up', 1], ['Inactive', 1]] as const) {
      await expect(tab(page, name)).toHaveAttribute('data-count', String(count))
    }
    await expect(tab(page, 'All')).toHaveAttribute('aria-selected', 'true')
    await expect(table(page).getByRole('row')).toHaveCount(8) // header + 7

    const night = rowFor(page, 'NIGHTSALE')
    await expect(night).toContainText('12% off')
    await expect(night.getByTestId('uses')).toHaveText('37 / 100')
    await expect(night).toContainText('Rs 1,284,000')
    await expect(night).toContainText('Until')
    await expect(night.locator('[data-state]')).toHaveText('Active')
    const welcome = rowFor(page, 'WELCOME500')
    await expect(welcome).toContainText('Rs 500 off orders of Rs 20,000 or more')
    await expect(welcome.getByTestId('uses')).toHaveText('0 / ∞')
    await expect(welcome).toContainText('No end date')
    await expect(rowFor(page, 'LAUNCH50').locator('[data-state]')).toHaveText('Used up')
    await expect(rowFor(page, 'EID2027').locator('[data-state]')).toHaveText('Scheduled')
    await expect(rowFor(page, 'BLACKFRIDAY').locator('[data-state]')).toHaveText('Expired')
    await expect(rowFor(page, 'STAFFONLY').locator('[data-state]')).toHaveText('Inactive')
    await expect(rowFor(page, 'STAFFONLY').getByRole('button', { name: 'Activate STAFFONLY' })).toBeVisible()

    await tab(page, 'Scheduled').click()
    await expect(page).toHaveURL(/state=scheduled/)
    await expect(table(page).getByRole('row')).toHaveCount(2)
    await expect(rowFor(page, 'EID2027')).toBeVisible()
    expect(api.calls.at(-1)?.path).toContain('state=scheduled')

    await tab(page, 'Used up').click()
    await expect(page).toHaveURL(/state=used_up/)
    await expect(rowFor(page, 'LAUNCH50')).toBeVisible()
    await expect(table(page).getByRole('row')).toHaveCount(2)

    await tab(page, 'All').click()
    await expect(page).not.toHaveURL(/state=/)

    // Search is by code, case-insensitive; the counts follow the search
    await page.getByLabel('Search codes').fill('night')
    await expect(page).toHaveURL(/q=night/)
    await expect(table(page).getByRole('row')).toHaveCount(2)
    await expect(tab(page, 'Active')).toHaveAttribute('data-count', '1')
    await expect(tab(page, 'Expired')).toHaveAttribute('data-count', '0')
    expect(api.calls.at(-1)?.path).toContain('q=NIGHT')
    await expect(page.getByText('1 code match “night”')).toBeVisible()

    await page.reload()
    await expect(page.getByLabel('Search codes')).toHaveValue('night')
    await expect(rowFor(page, 'NIGHTSALE')).toBeVisible()

    await page.getByLabel('Search codes').fill('NOPE-NOTHING')
    await expect(page.getByText('No codes match')).toBeVisible()
  })

  test('copy code puts the code on the clipboard', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await openList(page)
    await rowFor(page, 'NIGHTSALE').getByRole('button', { name: 'Copy code NIGHTSALE' }).click()
    await expect(rowFor(page, 'NIGHTSALE').getByRole('button', { name: 'Copied' })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('NIGHTSALE')
  })

  test('empty tab shows a friendly empty state', async ({ page }) => {
    const state = createDiscountsState('OWNER')
    state.discounts = state.discounts.filter((d) => d.state !== 'scheduled')
    await openList(page, 'OWNER', state)
    await tab(page, 'Scheduled').click()
    await expect(page.getByText('No scheduled codes')).toBeVisible()
  })
})

test.describe('create and edit (mocked API)', () => {
  test('happy path: percent code with minimum, max uses and end date; row and counts update in place', async ({ page }) => {
    const api = await openList(page, 'MANAGER')
    await page.getByRole('button', { name: 'New code' }).click()
    const dialog = newDialog(page)
    await dialog.getByLabel('Code', { exact: true }).fill('summer25')
    await expect(dialog.getByLabel('Code', { exact: true })).toHaveValue('SUMMER25')
    await expect(dialog.getByRole('radio', { name: 'Percent off' })).toHaveAttribute('aria-checked', 'true')
    await dialog.getByLabel('Percent off').fill('25')
    await fillMoney(dialog.getByLabel('Minimum order'), '50000')
    await dialog.getByLabel('Maximum uses (optional)').fill('200')
    const ends = karachiInput(30)
    await dialog.getByLabel('Ends', { exact: true }).fill(ends)
    await expect(dialog.getByTestId('discount-preview')).toHaveText('Shoppers see: 25% off orders of Rs 50,000 or more')
    await dialog.getByRole('button', { name: 'Create code' }).click()
    await expect(dialog).toBeHidden()

    expect(api.calls.find((c) => c.method === 'POST')?.body).toEqual({
      code: 'SUMMER25',
      type: 'PERCENT',
      value: 25,
      minSubtotal: 50_000_00,
      maxUses: 200,
      startsAt: null,
      endsAt: `${ends}:00+05:00`,
      active: true,
    })
    await expect(page.getByRole('status').filter({ hasText: 'SUMMER25 created — 25% off orders of Rs 50,000 or more.' })).toBeVisible()
    await expect(rowFor(page, 'SUMMER25').getByTestId('uses')).toHaveText('0 / 200')
    await expect(tab(page, 'All')).toHaveAttribute('data-count', '8')
    await expect(tab(page, 'Active')).toHaveAttribute('data-count', '4')
    // No refetch was needed to show it
    expect(api.calls.filter((c) => c.method === 'GET' && c.path.startsWith('/discounts?'))).toHaveLength(1)
  })

  test('fixed amount code: type switch shows the money field and stores paisa; generate makes a code', async ({ page }) => {
    const api = await openList(page)
    await page.getByRole('button', { name: 'New code' }).click()
    const dialog = newDialog(page)
    await dialog.getByRole('button', { name: 'Generate' }).click()
    await expect(dialog.getByLabel('Code', { exact: true })).toHaveValue(/^NOCTIS-[A-Z0-9]{6}$/)
    await dialog.getByLabel('Code', { exact: true }).fill('WINTER5K')

    await dialog.getByLabel('Percent off').fill('10')
    await dialog.getByRole('radio', { name: 'Fixed amount' }).click()
    await expect(dialog.getByRole('radio', { name: 'Fixed amount' })).toHaveAttribute('aria-checked', 'true')
    await expect(dialog.getByLabel('Percent off')).toHaveCount(0)
    // The percent did not carry over as rupees
    await expect(dialog.getByLabel('Amount off')).toHaveValue('')
    await fillMoney(dialog.getByLabel('Amount off'), '5000')
    await expect(dialog.getByTestId('discount-preview')).toHaveText('Shoppers see: Rs 5,000 off')
    await dialog.getByRole('switch', { name: 'Active' }).click()
    await dialog.getByRole('button', { name: 'Create code' }).click()
    await expect(dialog).toBeHidden()
    expect(api.calls.find((c) => c.method === 'POST')?.body).toMatchObject({ code: 'WINTER5K', type: 'FIXED', value: 5_000_00, minSubtotal: 0, maxUses: null, active: false })
    await expect(rowFor(page, 'WINTER5K').locator('[data-state]')).toHaveText('Inactive')
    await expect(tab(page, 'Inactive')).toHaveAttribute('data-count', '2')
  })

  test('validation: empty, short and bad codes, percent over 100, empty amount, end before start — nothing sent', async ({ page }) => {
    const api = await openList(page)
    await page.getByRole('button', { name: 'New code' }).click()
    const dialog = newDialog(page)
    const code = dialog.getByLabel('Code', { exact: true })
    const submit = dialog.getByRole('button', { name: 'Create code' })

    await submit.click()
    await expect(dialog.getByText('At least 3 characters')).toBeVisible()
    await expect(dialog.getByText('Enter a percent')).toBeVisible()
    await expect(code).toHaveAttribute('aria-invalid', 'true')

    await code.fill('SAVE 10!')
    await expect(dialog.getByText('Letters, numbers, - and _ only')).toBeVisible()
    await code.fill('A'.repeat(31))
    await expect(dialog.getByText('At most 30 characters')).toBeVisible()
    await code.fill('SAVE-10_X')
    await expect(dialog.getByText('Letters, numbers, - and _ only')).toBeHidden()

    // Rules that look at more than one field run once each field is valid
    await dialog.getByLabel('Percent off').fill('150')
    await submit.click()
    await expect(dialog.getByText('At most 100%')).toBeVisible()
    await dialog.getByLabel('Percent off').fill('0')
    await submit.click()
    await expect(dialog.getByText('Must be more than 0')).toBeVisible()
    await dialog.getByLabel('Percent off').fill('100')

    await dialog.getByLabel('Starts', { exact: true }).fill(karachiInput(10, '10:00'))
    await dialog.getByLabel('Ends', { exact: true }).fill(karachiInput(5, '10:00'))
    await submit.click()
    await expect(dialog.getByText('Must be after the start')).toBeVisible()
    // Same minute is not "after" either
    await dialog.getByLabel('Ends', { exact: true }).fill(karachiInput(10, '10:00'))
    await submit.click()
    await expect(dialog.getByText('Must be after the start')).toBeVisible()
    // Clearing the end date fixes it
    await dialog.getByRole('button', { name: 'Clear ends' }).click()
    await expect(dialog.getByLabel('Ends', { exact: true })).toHaveValue('')

    // Fixed with no amount
    await dialog.getByRole('radio', { name: 'Fixed amount' }).click()
    await submit.click()
    await expect(dialog.getByText('Enter an amount')).toBeVisible()
    await dialog.getByLabel('Maximum uses (optional)').fill('0')
    await submit.click()
    await expect(dialog.getByText('At least 1')).toBeVisible()

    expect(writes(api)).toHaveLength(0)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
    expect(writes(api)).toHaveLength(0)
  })

  test('CODE_TAKEN from the API shows under the code field', async ({ page }) => {
    const api = await openList(page)
    await page.getByRole('button', { name: 'New code' }).click()
    const dialog = newDialog(page)
    await dialog.getByLabel('Code', { exact: true }).fill('nightsale')
    await dialog.getByLabel('Percent off').fill('5')
    await dialog.getByRole('button', { name: 'Create code' }).click()
    await expect(dialog.getByLabel('Code', { exact: true })).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByText('That code is already taken')).toBeVisible()
    await expect(dialog.getByLabel('Code', { exact: true })).toBeFocused()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(1)
    // Fix it and save
    await dialog.getByLabel('Code', { exact: true }).fill('NIGHTSALE2')
    await dialog.getByRole('button', { name: 'Create code' }).click()
    await expect(dialog).toBeHidden()
    await expect(rowFor(page, 'NIGHTSALE2')).toBeVisible()
  })

  test('edit a used code: code and type locked, value saves with the whole body', async ({ page }) => {
    const api = await openList(page)
    const night = discountByCode(api.state, 'NIGHTSALE')
    await rowFor(page, 'NIGHTSALE').getByRole('button', { name: 'Edit NIGHTSALE' }).click()
    const dialog = page.getByRole('dialog', { name: 'Edit NIGHTSALE' })
    await expect(dialog.getByLabel('Code', { exact: true })).toBeDisabled()
    await expect(dialog.getByText("Used 37 times, so the code and type can't change.")).toBeVisible()
    await expect(dialog.getByRole('radio', { name: 'Fixed amount' })).toBeDisabled()
    await expect(dialog.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    await expect(dialog.getByLabel('Percent off')).toHaveValue('12')
    await expect(dialog.getByLabel('Maximum uses (optional)')).toHaveValue('100')
    await dialog.getByLabel('Percent off').fill('15')
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog).toBeHidden()
    expect(api.calls.find((c) => c.method === 'PATCH')).toMatchObject({
      path: `/discounts/${night.id}`,
      body: { code: 'NIGHTSALE', type: 'PERCENT', value: 15, minSubtotal: 0, maxUses: 100, startsAt: night.startsAt, endsAt: night.endsAt, active: true },
    })
    await expect(rowFor(page, 'NIGHTSALE')).toContainText('15% off')
    await expect(page.getByRole('status').filter({ hasText: 'NIGHTSALE saved.' })).toBeVisible()
  })

  test('CODE_LOCKED from the API (used meanwhile) shows under the code field', async ({ page }) => {
    const api = await openList(page)
    const welcome = discountByCode(api.state, 'WELCOME500')
    api.override(async (req, route) => {
      if (req.method() !== 'PATCH') return false
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ statusCode: 409, code: 'CODE_LOCKED', message: 'Used on an order since you opened it', fields: { code: 'Used on an order since you opened it' } }),
      })
      return true
    })
    await rowFor(page, 'WELCOME500').getByRole('button', { name: 'Edit WELCOME500' }).click()
    const dialog = page.getByRole('dialog', { name: 'Edit WELCOME500' })
    await expect(dialog.getByLabel('Amount off')).toHaveValue('500')
    await expect(dialog.getByLabel('Minimum order')).toHaveValue('20,000')
    await dialog.getByLabel('Code', { exact: true }).fill('WELCOME600')
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog.getByText('Used on an order since you opened it')).toBeVisible()
    await expect(dialog.getByLabel('Code', { exact: true })).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog).toBeVisible()
    // The table still shows the stored code
    await expect(rowFor(page, 'WELCOME500')).toBeVisible()
    expect(welcome.code).toBe('WELCOME500')
  })
})

test.describe('deactivate and delete (mocked API)', () => {
  test('deactivate quick action moves the row between states and back', async ({ page }) => {
    const api = await openList(page)
    await rowFor(page, 'VIP15').getByRole('button', { name: 'Deactivate VIP15' }).click()
    await expect(rowFor(page, 'VIP15').locator('[data-state]')).toHaveText('Inactive')
    await expect(tab(page, 'Active')).toHaveAttribute('data-count', '2')
    await expect(tab(page, 'Inactive')).toHaveAttribute('data-count', '2')
    await expect(page.getByRole('status').filter({ hasText: 'VIP15 deactivated' })).toBeVisible()
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ code: 'VIP15', active: false, value: 15, minSubtotal: 100_000_00 })

    await tab(page, 'Inactive').click()
    await expect(rowFor(page, 'VIP15')).toBeVisible()
    await rowFor(page, 'VIP15').getByRole('button', { name: 'Activate VIP15' }).click()
    // On the Inactive tab the re-activated row leaves the list
    await expect(rowFor(page, 'VIP15')).toBeHidden()
    await expect(tab(page, 'Inactive')).toHaveAttribute('data-count', '1')
    await expect(page.getByRole('status').filter({ hasText: 'VIP15 is on again (active).' })).toBeVisible()
  })

  test('delete an unused code after confirming; cancel sends nothing', async ({ page }) => {
    const api = await openList(page)
    await rowFor(page, 'WELCOME500').getByRole('button', { name: 'Delete WELCOME500' }).click()
    const dialog = page.getByRole('dialog', { name: 'Delete WELCOME500?' })
    await expect(dialog).toContainText('No orders have used it yet')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
    expect(writes(api)).toHaveLength(0)

    const id = discountByCode(api.state, 'WELCOME500').id
    await rowFor(page, 'WELCOME500').getByRole('button', { name: 'Delete WELCOME500' }).click()
    await dialog.getByRole('button', { name: 'Delete code' }).click()
    await expect(dialog).toBeHidden()
    expect(api.calls.find((c) => c.method === 'DELETE')?.path).toBe(`/discounts/${id}`)
    await expect(rowFor(page, 'WELCOME500')).toBeHidden()
    await expect(tab(page, 'All')).toHaveAttribute('data-count', '6')
    await expect(tab(page, 'Active')).toHaveAttribute('data-count', '2')
    await expect(page.getByRole('status').filter({ hasText: 'WELCOME500 deleted.' })).toBeVisible()
  })

  test('a used code explains why it cannot be deleted and offers to deactivate instead', async ({ page }) => {
    const api = await openList(page)
    await rowFor(page, 'NIGHTSALE').getByRole('button', { name: 'Delete NIGHTSALE' }).click()
    const dialog = page.getByRole('dialog', { name: 'Delete NIGHTSALE?' })
    await expect(dialog).toContainText('NIGHTSALE was used on 37 orders (Rs 1,284,000 off in total)')
    await expect(dialog).toContainText('Deactivate it instead')
    await expect(dialog.getByRole('button', { name: 'Delete code' })).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Deactivate instead' }).click()
    await expect(dialog).toBeHidden()
    await expect(rowFor(page, 'NIGHTSALE').locator('[data-state]')).toHaveText('Inactive')
    expect(api.calls.filter((c) => c.method === 'DELETE')).toHaveLength(0)
    expect(api.calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ code: 'NIGHTSALE', active: false })

    // An inactive used code: nothing more to offer
    await rowFor(page, 'STAFFONLY').getByRole('button', { name: 'Delete STAFFONLY' }).click()
    const staff = page.getByRole('dialog', { name: 'Delete STAFFONLY?' })
    await expect(staff).toContainText('It is already inactive.')
    await expect(staff.getByRole('button', { name: 'Deactivate instead' })).toHaveCount(0)
    await staff.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(staff).toBeHidden()
  })

  test('IN_USE from the API (used since the list loaded) turns into the deactivate offer', async ({ page }) => {
    const api = await openList(page)
    api.override(async (req, route) => {
      if (req.method() !== 'DELETE') return false
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ statusCode: 409, code: 'IN_USE', message: 'Orders used this code — deactivate it instead' }),
      })
      return true
    })
    await rowFor(page, 'VIP15').getByRole('button', { name: 'Delete VIP15' }).click()
    const dialog = page.getByRole('dialog', { name: 'Delete VIP15?' })
    await dialog.getByRole('button', { name: 'Delete code' }).click()
    await expect(dialog.getByRole('alert')).toContainText("VIP15 was used on orders, so it can't be deleted")
    await dialog.getByRole('button', { name: 'Deactivate instead' }).click()
    await expect(dialog).toBeHidden()
    await expect(rowFor(page, 'VIP15').locator('[data-state]')).toHaveText('Inactive')
  })
})

test.describe('discount codes permissions (mocked API)', () => {
  for (const role of ['OWNER', 'MANAGER'] as const) {
    test(`${role} can open and manage discount codes`, async ({ page }) => {
      await openList(page, role)
      await expect(page.getByRole('button', { name: 'New code' })).toBeVisible()
      await expect(rowFor(page, 'VIP15').getByRole('button', { name: 'Delete VIP15' })).toBeVisible()
    })
  }

  for (const role of ['ACCOUNTANT', 'STAFF'] as const) {
    test(`${role} is shown the forbidden page and the API is never asked`, async ({ page }) => {
      const api = await mockDiscountsApi(page, createDiscountsState(role))
      await page.goto('/discounts')
      await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
      await expect(page.getByRole('table', { name: 'Discount codes' })).toHaveCount(0)
      expect(api.calls.filter((c) => c.path.startsWith('/discounts'))).toHaveLength(0)
    })
  }

  test('an API 403 (role changed while signed in) shows the forbidden page', async ({ page }) => {
    const api = await mockDiscountsApi(page, createDiscountsState('OWNER'))
    api.override(async (_req, route, url) => {
      if (!url.pathname.startsWith('/api/discounts')) return false
      await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ statusCode: 403, code: 'FORBIDDEN', message: 'Not allowed' }) })
      return true
    })
    await page.goto('/discounts')
    await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
  })

  test('phone width: no sideways page scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openList(page)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
