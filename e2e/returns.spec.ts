import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  createReturnsState,
  expectNoHorizontalScroll,
  mockReturnsApi,
  PHONE,
  returnByNumber,
  type ReturnsMockState,
} from './returns-helpers'

/**
 * Returns list and detail against the in-memory API in returns-helpers.ts (page.route).
 * Real-API flows are in returns-api.spec.ts.
 */

const table = (page: Page) => page.getByRole('table', { name: 'Returns' })
const rowFor = (page: Page, number: string) => page.getByRole('row', { name: `Open return for ${number}` })
const tab = (page: Page, name: string) => page.getByRole('tab', { name: new RegExp(`^${name}\\b`) })
const badge = (page: Page) => page.getByRole('heading', { level: 1 }).locator('..').locator('[data-status]')

async function openReturn(page: Page, state: ReturnsMockState, number: string) {
  await page.goto(`/returns/${returnByNumber(state, number).id}`)
  await expect(page.getByRole('heading', { level: 1, name: `Return for ${number}` })).toBeVisible()
}

/** MoneyField swaps "379,499" for "379499" on focus; click first so fill() replaces the whole value. */
async function fillMoney(field: Locator, rupees: string) {
  await field.click()
  await field.fill(rupees)
}

test.describe('returns list (mocked API)', () => {
  test('status tabs with counts, URL-driven tabs and search', async ({ page }) => {
    const api = await mockReturnsApi(page, createReturnsState('OWNER'))
    await page.goto('/returns')
    await expect(page.getByRole('heading', { name: 'Returns', level: 1 })).toBeVisible()

    // Requested is the default tab
    await expect(tab(page, 'Requested')).toHaveAttribute('aria-selected', 'true')
    for (const [name, count] of [['Requested', 2], ['Approved', 2], ['Received', 1], ['Refunded', 1], ['Rejected', 1], ['All', 7]] as const) {
      await expect(tab(page, name)).toHaveAttribute('data-count', String(count))
    }
    await expect(rowFor(page, 'NX-10042')).toBeVisible()
    await expect(rowFor(page, 'NX-10057')).toBeVisible()
    await expect(table(page).getByRole('row')).toHaveCount(3) // header + 2
    const sara = rowFor(page, 'NX-10042')
    await expect(sara).toContainText('Sara Ahmed')
    await expect(sara).toContainText('Aura 14')
    await expect(sara).toContainText('+1 more')
    await expect(sara).toContainText('Rs 379,499')
    await expect(sara).toContainText('dead pixels')

    await tab(page, 'Approved').click()
    await expect(page).toHaveURL(/status=APPROVED/)
    await expect(rowFor(page, 'NX-10031')).toBeVisible()
    await expect(rowFor(page, 'NX-10042')).toBeHidden()
    expect(api.calls.some((c) => c.path.startsWith('/returns?') && c.path.includes('status=APPROVED'))).toBe(true)

    await tab(page, 'All').click()
    await expect(page).toHaveURL(/status=all/)
    await expect(table(page).getByRole('row')).toHaveCount(8)
    expect(api.calls.at(-1)?.path).not.toContain('status=')

    // Search narrows the list and the counts; it lives in the URL
    await page.getByLabel('Search returns').fill('NX-10031')
    await expect(page).toHaveURL(/q=NX-10031/)
    await expect(table(page).getByRole('row')).toHaveCount(2)
    await expect(tab(page, 'Approved')).toHaveAttribute('data-count', '1')
    await expect(tab(page, 'Requested')).toHaveAttribute('data-count', '0')

    // A phone typed the local way finds the +92 number
    await page.getByLabel('Search returns').fill('0300 1234567')
    await expect(rowFor(page, 'NX-10042')).toBeVisible()
    await expect(rowFor(page, 'NX-10008')).toBeVisible()
    expect(api.calls.at(-1)?.path).toContain('q=3001234567')

    // Reload keeps tab and search
    await page.reload()
    await expect(page.getByLabel('Search returns')).toHaveValue('0300 1234567')
    await expect(tab(page, 'All')).toHaveAttribute('aria-selected', 'true')

    // Nothing found
    await page.getByLabel('Search returns').fill('nobody-by-this-name')
    await expect(page.getByText('No returns match')).toBeVisible()
  })

  test('clicking a row opens the return', async ({ page }) => {
    const state = createReturnsState('STAFF')
    await mockReturnsApi(page, state)
    await page.goto('/returns')
    await rowFor(page, 'NX-10057').click()
    await expect(page).toHaveURL(new RegExp(`/returns/${returnByNumber(state, 'NX-10057').id}$`))
    await expect(page.getByRole('heading', { level: 1, name: 'Return for NX-10057' })).toBeVisible()
  })
})

test.describe('return detail (mocked API)', () => {
  test('happy path: approve → receive with one item kept out → refund; list counts follow', async ({ page }) => {
    const state = createReturnsState('OWNER')
    const api = await mockReturnsApi(page, state)
    await page.goto('/returns')
    await expect(tab(page, 'Requested')).toHaveAttribute('data-count', '2')
    await rowFor(page, 'NX-10042').click()
    await expect(page.getByRole('heading', { level: 1, name: 'Return for NX-10042' })).toBeVisible()

    // Detail content
    await expect(badge(page)).toHaveText('Requested')
    await expect(page.getByRole('region', { name: 'Reason' })).toContainText('three dead pixels')
    const items = page.getByTestId('return-item')
    await expect(items).toHaveCount(2)
    await expect(items.first()).toContainText('Aura 14')
    await expect(items.first()).toContainText('Obsidian · 16GB · 512GB')
    await expect(items.first()).toContainText('NX-AURA14-16-512')
    await expect(items.first()).toContainText('Rs 289,999 each')
    await expect(page.getByRole('status', { name: 'Suggested refund' })).toHaveText('Rs 379,499')
    await expect(page.getByRole('link', { name: 'NX-10042' })).toHaveAttribute('href', '/orders/ord-10042')
    await expect(page.getByRole('link', { name: 'Sara Ahmed' })).toHaveAttribute('href', '/customers/cus-sara')
    await expect(page.getByRole('link', { name: '0300 1234567' })).toHaveAttribute('href', 'tel:+923001234567')
    await expect(page.getByTestId('timeline-step')).toHaveCount(4)
    await expect(page.getByTestId('timeline-step').nth(1)).toHaveAttribute('data-state', 'current')

    // Approve with a note
    await page.getByRole('button', { name: 'Approve' }).click()
    const approve = page.getByRole('dialog', { name: 'Approve this return?' })
    await approve.getByLabel('Note (optional)').fill('Courier pickup booked for Thursday')
    await approve.getByRole('button', { name: 'Approve return' }).click()
    await expect(approve).toBeHidden()
    await expect(badge(page)).toHaveText('Approved')
    await expect(page.getByRole('status').filter({ hasText: 'Return approved' })).toBeVisible()
    expect(api.calls.find((c) => c.path.endsWith('/approve'))?.body).toEqual({ note: 'Courier pickup booked for Thursday' })
    await expect(page.getByTestId('timeline-step').nth(1)).toHaveAttribute('data-state', 'done')
    await expect(page.getByTestId('timeline-step').nth(1)).toContainText('Courier pickup booked')

    // Receive: the display came back damaged
    await page.getByRole('button', { name: 'Mark as received' }).click()
    const receive = page.getByRole('dialog', { name: 'Receive the returned items' })
    const auraSwitch = receive.getByRole('switch', { name: 'Put back in stock: Aura 14' })
    const vegaSwitch = receive.getByRole('switch', { name: 'Put back in stock: Vega 27 Display' })
    await expect(auraSwitch).toHaveAttribute('aria-checked', 'true')
    await expect(vegaSwitch).toHaveAttribute('aria-checked', 'true')
    await expect(receive.getByTestId('receive-summary')).toContainText('+2 back in stock')
    await vegaSwitch.click()
    await expect(vegaSwitch).toHaveAttribute('aria-checked', 'false')
    await expect(receive.getByText('Kept out of stock as damaged')).toBeVisible()
    await expect(receive.getByTestId('receive-summary')).toContainText('+1 back in stock · 1 kept out')
    await receive.getByRole('button', { name: 'Mark as received' }).click()
    await expect(receive).toBeHidden()
    await expect(badge(page)).toHaveText('Received')
    await expect(page.getByRole('status').filter({ hasText: '1 unit back in stock, 1 kept out as damaged' })).toBeVisible()
    expect(api.calls.find((c) => c.path.endsWith('/receive'))?.body).toEqual({
      items: [
        { returnItemId: 'ri-1-1', restock: true },
        { returnItemId: 'ri-1-2', restock: false },
      ],
    })
    expect(state.restocked).toEqual({ 'NX-AURA14-16-512': 1 })
    await expect(items.first()).toContainText('Back in stock')
    await expect(items.nth(1)).toContainText('Kept out (damaged)')

    // Refund: prefilled with the suggested amount
    await page.getByRole('button', { name: 'Record refund' }).click()
    const refund = page.getByRole('dialog', { name: 'Record the refund' })
    await expect(refund.getByLabel('Amount refunded')).toHaveValue('379,499')
    await fillMoney(refund.getByLabel('Amount refunded'), '289999')
    await refund.getByLabel('How it was refunded').fill('Refunded by bank transfer, Meezan ref 004512')
    await refund.getByRole('button', { name: 'Record refund' }).click()
    await expect(refund).toBeHidden()
    await expect(badge(page)).toHaveText('Refunded')
    await expect(page.getByRole('status', { name: 'Refunded amount' })).toHaveText('Rs 289,999')
    expect(api.calls.find((c) => c.path.endsWith('/refund'))?.body).toEqual({ amount: 289_999_00, note: 'Refunded by bank transfer, Meezan ref 004512' })
    await expect(page.getByRole('group', { name: 'Return actions' })).toHaveCount(0)
    await expect(page.getByTestId('timeline-step').filter({ hasText: 'Refunded' })).toHaveAttribute('data-state', 'done')
    await expect(page.getByRole('region', { name: 'Order' }).locator('[data-status]')).toHaveText('Returned')

    // Back on the list: the cached counts moved without a reload
    await page.getByRole('link', { name: 'Returns' }).first().click()
    await expect(tab(page, 'Requested')).toHaveAttribute('data-count', '1')
    await expect(rowFor(page, 'NX-10042')).toBeHidden()
    await tab(page, 'Refunded').click()
    await expect(rowFor(page, 'NX-10042')).toBeVisible()
    await expect(rowFor(page, 'NX-10042')).toContainText('refunded')
  })

  test('reject from Requested with a note', async ({ page }) => {
    const state = createReturnsState('MANAGER')
    const api = await mockReturnsApi(page, state)
    await openReturn(page, state, 'NX-10057')
    await page.getByRole('button', { name: 'Reject' }).click()
    const dialog = page.getByRole('dialog', { name: 'Reject this return?' })
    await dialog.getByLabel('Why it was rejected (optional)').fill('Box opened and used for two weeks')
    await dialog.getByRole('button', { name: 'Not now' }).click()
    await expect(dialog).toBeHidden()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)

    await page.getByRole('button', { name: 'Reject' }).click()
    await dialog.getByLabel('Why it was rejected (optional)').fill('Box opened and used for two weeks')
    await dialog.getByRole('button', { name: 'Reject return' }).click()
    await expect(dialog).toBeHidden()
    await expect(badge(page)).toHaveText('Rejected')
    await expect(page.getByRole('group', { name: 'Return actions' })).toHaveCount(0)
    const last = page.getByTestId('timeline-step').last()
    await expect(last).toHaveAttribute('data-state', 'stopped')
    await expect(last).toContainText('Box opened and used for two weeks')
    expect(api.calls.find((c) => c.path.endsWith('/reject'))?.body).toEqual({ note: 'Box opened and used for two weeks' })
  })

  test('an approved return can still be rejected; an empty note is not sent', async ({ page }) => {
    const state = createReturnsState('OWNER')
    const api = await mockReturnsApi(page, state)
    await openReturn(page, state, 'NX-10031')
    await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Reject' }).click()
    await page.getByRole('dialog', { name: 'Reject this return?' }).getByRole('button', { name: 'Reject return' }).click()
    await expect(badge(page)).toHaveText('Rejected')
    expect(api.calls.find((c) => c.path.endsWith('/reject'))?.body).toEqual({})
    // Rejected after approval: the approval step stays done
    await expect(page.getByTestId('timeline-step').filter({ hasText: 'Approved' })).toHaveAttribute('data-state', 'done')
  })

  test('refund validation: empty amount, then REFUND_TOO_HIGH on the field', async ({ page }) => {
    const state = createReturnsState('OWNER')
    const api = await mockReturnsApi(page, state)
    await openReturn(page, state, 'NX-10019')
    await page.getByRole('button', { name: 'Record refund' }).click()
    const dialog = page.getByRole('dialog', { name: 'Record the refund' })
    const amount = dialog.getByLabel('Amount refunded')
    await expect(amount).toHaveValue('289,999')

    await fillMoney(amount, '')
    await dialog.getByRole('button', { name: 'Record refund' }).click()
    await expect(dialog.getByText('Enter the amount refunded')).toBeVisible()
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)

    // Order total is Rs 290,499 (item + delivery): ask for more
    await fillMoney(amount, '300000')
    await dialog.getByRole('button', { name: 'Record refund' }).click()
    await expect(dialog.getByText('The most you can refund on this order is Rs 290,499')).toBeVisible()
    await expect(amount).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog).toBeVisible()
    await expect(badge(page)).toHaveText('Received')

    // Full order total (with delivery) is allowed
    await fillMoney(amount, '290499')
    await dialog.getByRole('button', { name: 'Record refund' }).click()
    await expect(dialog).toBeHidden()
    await expect(badge(page)).toHaveText('Refunded')
    await expect(page.getByRole('status', { name: 'Refunded amount' })).toHaveText('Rs 290,499')
  })

  test('BAD_STATUS race: someone else approved first → calm notice and the real state', async ({ page }) => {
    const state = createReturnsState('STAFF')
    const api = await mockReturnsApi(page, state)
    const ret = returnByNumber(state, 'NX-10057')
    await openReturn(page, state, 'NX-10057')
    // Another admin approves while this page is open
    ret.status = 'APPROVED'
    await page.getByRole('button', { name: 'Approve' }).click()
    await page.getByRole('dialog', { name: 'Approve this return?' }).getByRole('button', { name: 'Approve return' }).click()
    await expect(page.getByRole('dialog', { name: 'Approve this return?' })).toBeHidden()
    const notice = page.getByRole('status').filter({ hasText: 'Someone else has already handled this step' })
    await expect(notice).toBeVisible()
    await expect(page.getByRole('alert').filter({ hasText: 'Someone else' })).toHaveCount(0) // calm, not an error
    await expect(badge(page)).toHaveText('Approved')
    await expect(page.getByRole('button', { name: 'Mark as received' })).toBeVisible()
    const gets = api.calls.filter((c) => c.method === 'GET' && c.path === `/returns/${ret.id}`).length
    await page.getByRole('button', { name: 'Refresh' }).click()
    await expect(notice).toBeHidden()
    expect(api.calls.filter((c) => c.method === 'GET' && c.path === `/returns/${ret.id}`).length).toBeGreaterThan(gets)
  })

  test('other API errors stay in the dialog', async ({ page }) => {
    const state = createReturnsState('OWNER')
    const api = await mockReturnsApi(page, state)
    api.override((req, route, url) => {
      if (req.method() === 'POST' && url.pathname.endsWith('/approve')) {
        void route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, code: 'INTERNAL', message: 'The server had a problem.' }) })
        return true
      }
      return false
    })
    await openReturn(page, state, 'NX-10042')
    await page.getByRole('button', { name: 'Approve' }).click()
    const dialog = page.getByRole('dialog', { name: 'Approve this return?' })
    await dialog.getByRole('button', { name: 'Approve return' }).click()
    await expect(dialog.getByRole('alert')).toHaveText('The server had a problem.')
    await expect(badge(page)).toHaveText('Requested')
  })

  test('ACCOUNTANT sees returns read-only', async ({ page }) => {
    const state = createReturnsState('ACCOUNTANT')
    await mockReturnsApi(page, state)
    await page.goto('/returns')
    await expect(page.getByText('Your role can view them')).toBeVisible()
    await expect(rowFor(page, 'NX-10042')).toBeVisible()
    await openReturn(page, state, 'NX-10042')
    await expect(page.getByTestId('read-only')).toBeVisible()
    await expect(page.getByRole('group', { name: 'Return actions' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0)
    await openReturn(page, state, 'NX-10019')
    await expect(page.getByRole('button', { name: 'Record refund' })).toHaveCount(0)
  })

  test('STAFF can act on returns', async ({ page }) => {
    const state = createReturnsState('STAFF')
    await mockReturnsApi(page, state)
    await openReturn(page, state, 'NX-10063')
    await expect(page.getByTestId('read-only')).toHaveCount(0)
    await page.getByRole('button', { name: 'Mark as received' }).click()
    const dialog = page.getByRole('dialog', { name: 'Receive the returned items' })
    await dialog.getByRole('button', { name: 'Mark as received' }).click()
    await expect(badge(page)).toHaveText('Received')
    expect(state.restocked).toEqual({ 'NX-HALO13-16-512': 1 })
  })

  test('unknown return id shows a not-found message', async ({ page }) => {
    await mockReturnsApi(page, createReturnsState('OWNER'))
    await page.goto('/returns/does-not-exist')
    await expect(page.getByText('This return doesn’t exist')).toBeVisible()
  })
})

test.describe('returns at 390 px', () => {
  test.use({ viewport: PHONE })

  test('list, detail and receive dialog fit the phone width', async ({ page }) => {
    const state = createReturnsState('OWNER')
    await mockReturnsApi(page, state)
    await page.goto('/returns')
    await expect(rowFor(page, 'NX-10042')).toBeVisible()
    await expectNoHorizontalScroll(page)
    await tab(page, 'All').click()
    await expect(page).toHaveURL(/status=all/)
    await expectNoHorizontalScroll(page)

    await openReturn(page, state, 'NX-10031')
    await expectNoHorizontalScroll(page)
    await page.getByRole('button', { name: 'Mark as received' }).click()
    const dialog = page.getByRole('dialog', { name: 'Receive the returned items' })
    await dialog.getByRole('switch', { name: /Put back in stock: Nova 15/ }).click()
    await expectNoHorizontalScroll(page)
    await dialog.getByRole('button', { name: 'Mark as received' }).click()
    await expect(badge(page)).toHaveText('Received')
    await expectNoHorizontalScroll(page)
  })
})
