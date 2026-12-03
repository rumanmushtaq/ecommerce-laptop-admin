import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import { pngFile } from './catalog-helpers'
import { addDays, createFinanceState, expectNoHorizontalScroll, fillMoney, lastCall, mockFinanceApi, rs, today, type FinanceState } from './finance-helpers'
import { PHONE } from './returns-helpers'

/**
 * Expenses list, add/edit drawer with receipt photo, delete, filters in the URL and CSV export, against the
 * in-memory API in finance-helpers.ts. Categories and recurring are in expense-settings.spec.ts.
 */

const table = (page: Page) => page.getByRole('table', { name: 'Expenses' })
const row = (page: Page, title: string) => page.getByRole('row', { name: `Edit ${title}`, exact: true })
const drawer = (page: Page) => page.getByRole('dialog', { name: /Add expense|Edit expense/ })
const count = (page: Page) => page.getByTestId('expense-count')
const total = (page: Page) => page.getByTestId('expense-total')
const sum = (state: FinanceState, pick = (_: FinanceState['expenses'][number]) => true) =>
  state.expenses.filter(pick).reduce((s, e) => s + e.amount, 0)

async function open(page: Page, state: FinanceState, path = '/expenses') {
  const api = await mockFinanceApi(page, state)
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: 'Expenses' })).toBeVisible()
  return api
}

test.describe('expenses list (mocked API)', () => {
  test('rows, count and total of every match; more rows load on scroll', async ({ page }) => {
    const state = createFinanceState('ACCOUNTANT')
    const api = await open(page, state)
    await expect(count(page)).toHaveText('60')
    await expect(total(page)).toHaveText(rs(sum(state)))
    const rent = row(page, 'Shop rent')
    await expect(rent).toContainText(rs(150_000_00))
    await expect(rent).toContainText('Rent')
    await expect(rent).toContainText('Bank transfer')
    await expect(rent).toContainText('Mr. Aslam (landlord)')
    await expect(rent.getByRole('link', { name: 'Open receipt for Shop rent' })).toHaveAttribute('href', '/api/uploads/receipts/seed-rent.png')
    await expect(rent.getByLabel('Recurring')).toBeVisible()
    await expect(row(page, 'K-Electric bill')).toContainText('Rs 18,450.50')
    expect(lastCall(api, 'GET', '/expenses?')?.path).toContain('pageSize=50')

    // Page 2 arrives when scrolling to the bottom of the table
    const box = table(page).locator('xpath=ancestor::div[contains(@class,"nx-scroll")][1]')
    await box.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await expect.poll(() => api.calls.some((c) => c.path.includes('page=2'))).toBe(true)
    await box.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await expect(row(page, 'Rent expense 56')).toBeVisible()
  })

  test('filters: category, payment, search and dates go to the API and the URL; reload keeps them', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await open(page, state)

    await page.getByLabel('Category').selectOption({ label: 'Utilities' })
    await expect(page).toHaveURL(/category=cat-utilities/)
    const utilities = (e: FinanceState['expenses'][number]) => e.category.name === 'Utilities'
    await expect(count(page)).toHaveText(String(state.expenses.filter(utilities).length))
    await expect(total(page)).toHaveText(rs(sum(state, utilities)))
    await expect(page.getByText('match your filters')).toBeVisible()
    expect(lastCall(api, 'GET', '/expenses?')?.path).toContain('categoryId=cat-utilities')

    await page.getByLabel('Paid by').selectOption('JAZZCASH')
    await expect(page).toHaveURL(/payment=JAZZCASH/)
    await expect(row(page, 'K-Electric bill')).toBeVisible()
    expect(lastCall(api, 'GET', '/expenses?')?.path).toContain('paymentMethod=JAZZCASH')

    await page.getByLabel('Search expenses').fill('k-electric')
    await expect(page).toHaveURL(/q=k-electric/)
    await expect(count(page)).toHaveText('1')
    await expect(total(page)).toHaveText('Rs 18,450.50')

    await page.reload()
    await expect(page.getByLabel('Search expenses')).toHaveValue('k-electric')
    await expect(page.getByLabel('Category')).toHaveValue('cat-utilities')
    await expect(page.getByLabel('Paid by')).toHaveValue('JAZZCASH')
    await expect(count(page)).toHaveText('1')

    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(page).toHaveURL('/expenses')
    await expect(count(page)).toHaveText('60')

    // Date range: today only
    const t = today()
    await page.getByLabel('From').fill(t)
    await page.getByLabel('To').fill(t)
    await expect(page).toHaveURL(new RegExp(`from=${t}.*to=${t}`))
    await expect(count(page)).toHaveText('1')
    await expect(row(page, 'Shop rent')).toBeVisible()
    expect(lastCall(api, 'GET', '/expenses?')?.path).toContain(`from=${t}`)
  })

  test('edge: a reversed date range in the URL is read the right way round; junk filters are ignored', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const t = today()
    const api = await open(page, state, `/expenses?from=${t}&to=${addDays(t, -3)}&payment=BITCOIN&sort=nonsense`)
    await expect(count(page)).toHaveText('4')
    const path = lastCall(api, 'GET', '/expenses?')!.path
    expect(path).toContain(`from=${addDays(t, -3)}`)
    expect(path).toContain(`to=${t}`)
    expect(path).not.toContain('paymentMethod')
    expect(path).toContain('sort=date%3Adesc')
  })

  test('empty states: nothing matches, and no expenses at all', async ({ page }) => {
    const state = createFinanceState('OWNER')
    await open(page, state)
    await page.getByLabel('Search expenses').fill('no such expense anywhere')
    await expect(page.getByText('No expenses match')).toBeVisible()
    await expect(total(page)).toHaveText('Rs 0')

    state.expenses = []
    await page.goto('/expenses')
    await expect(page.getByText('No expenses yet')).toBeVisible()
    await expect(count(page)).toHaveText('0')
  })

  test('sort: amount high to low', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await open(page, state)
    await page.getByLabel('Sort').selectOption({ label: 'Amount: high to low' })
    await expect(page).toHaveURL(/sort=amount%3Adesc/)
    expect(lastCall(api, 'GET', '/expenses?')?.path).toContain('sort=amount%3Adesc')
    await expect(table(page).getByRole('row').nth(1)).toHaveAccessibleName('Edit Shop rent')
  })

  test('CSV export downloads with the current filters', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await open(page, state, '/expenses?category=cat-rent')
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export CSV' }).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/^expenses-\d{4}-\d{2}-\d{2}\.csv$/)
    expect(lastCall(api, 'GET', '/expenses/export.csv')?.path).toBe('/expenses/export.csv?categoryId=cat-rent&sort=date%3Adesc')
    const text = fs.readFileSync((await file.path())!, 'utf8')
    expect(text.split('\n')[0]).toBe('Date,Title,Category,Amount (Rs),Payment method,Vendor,Note,Receipt')
    expect(text).toContain('Shop rent')
    expect(text).not.toContain('K-Electric')
  })

  test('negative: export failing shows the reason', async ({ page }) => {
    const api = await open(page, createFinanceState('OWNER'))
    api.override((req, route) => {
      if (!req.url().includes('/export.csv')) return false
      void route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, code: 'INTERNAL', message: 'Export failed on the server.' }) })
      return true
    })
    await page.getByRole('button', { name: 'Export CSV' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'Export failed on the server.' })).toBeVisible()
  })

  test('phone width: no sideways page scroll', async ({ page }) => {
    await page.setViewportSize(PHONE)
    await open(page, createFinanceState('OWNER'))
    await expect(count(page)).toHaveText('60')
    await expectNoHorizontalScroll(page)
  })
})

test.describe('add, edit and delete an expense (mocked API)', () => {
  test('happy path: add with a receipt photo; the row, count and total update without a refetch', async ({ page }) => {
    const state = createFinanceState('ACCOUNTANT')
    const api = await open(page, state)
    const before = sum(state)
    const listCalls = () => api.calls.filter((c) => c.method === 'GET' && c.path.startsWith('/expenses?')).length
    const listed = listCalls()

    await page.getByRole('button', { name: 'Add expense' }).click()
    const d = drawer(page)
    await expect(d).toBeVisible()
    await expect(d.getByLabel('Date')).toHaveValue(today())
    await d.getByLabel('What was it for').fill('Bubble wrap and boxes')
    await fillMoney(d.getByLabel('Amount'), '4250.75')
    await d.getByLabel('Category').selectOption({ label: 'Packaging' })
    await d.getByLabel('Paid by').selectOption({ label: 'Easypaisa' })
    await d.getByLabel('Paid to (optional)').fill('Karachi Packaging Co.')
    await d.getByLabel('Note (optional)').fill('200 boxes for the winter sale')
    await d.getByTestId('receipts-file-input').setInputFiles(pngFile('receipt.png'))
    await expect(d.getByRole('img', { name: 'Receipt photo preview' })).toBeVisible()
    expect(lastCall(api, 'POST', '/uploads/sign')?.body).toEqual({ folder: 'receipts' })
    await d.getByRole('button', { name: 'Add expense' }).click()
    await expect(d).toBeHidden()

    const body = lastCall(api, 'POST', '/expenses')!.body as Record<string, unknown>
    expect(body).toMatchObject({
      title: 'Bubble wrap and boxes',
      amount: 4_250_75,
      date: today(),
      categoryId: 'cat-packaging',
      paymentMethod: 'EASYPAISA',
      vendor: 'Karachi Packaging Co.',
      note: '200 boxes for the winter sale',
      receipt: { url: '/api/uploads/receipts/upload-1.png', publicId: 'local:receipts/upload-1.png' },
    })
    const added = row(page, 'Bubble wrap and boxes')
    await expect(added).toBeVisible()
    await expect(added).toContainText('Rs 4,250.75')
    await expect(added.getByRole('link', { name: 'Open receipt for Bubble wrap and boxes' })).toBeVisible()
    await expect(count(page)).toHaveText('61')
    await expect(total(page)).toHaveText(rs(before + 4_250_75))
    expect(listCalls()).toBe(listed)
  })

  test('validation: empty form shows each field message and sends nothing', async ({ page }) => {
    const api = await open(page, createFinanceState('OWNER'))
    await page.getByRole('button', { name: 'Add expense' }).click()
    const d = drawer(page)
    await d.getByRole('button', { name: 'Add expense' }).click()
    await expect(d.getByText('At least 2 characters')).toBeVisible()
    await expect(d.getByText('Enter an amount')).toBeVisible()
    await expect(d.getByRole('alert').filter({ hasText: 'Choose a category' })).toBeVisible()
    expect(lastCall(api, 'POST', '/expenses')).toBeUndefined()

    // Fixing one field clears its message
    await d.getByLabel('What was it for').fill('Generator diesel')
    await d.getByRole('button', { name: 'Add expense' }).click()
    await expect(d.getByText('At least 2 characters')).toHaveCount(0)
    await expect(d.getByText('Enter an amount')).toBeVisible()
  })

  test('negative: the API refusing a future date shows under the date field', async ({ page }) => {
    const api = await open(page, createFinanceState('OWNER'))
    await page.getByRole('button', { name: 'Add expense' }).click()
    const d = drawer(page)
    await d.getByLabel('What was it for').fill('Advance rent')
    await fillMoney(d.getByLabel('Amount'), '150000')
    await d.getByLabel('Category').selectOption({ label: 'Rent' })
    // The picker caps at tomorrow; typed dates still reach the API, which answers fields.date
    await d.getByLabel('Date').fill(addDays(today(), 10))
    await d.getByRole('button', { name: 'Add expense' }).click()
    await expect(d.getByRole('alert').filter({ hasText: "Can't be in the future" })).toBeVisible()
    await expect(d.getByLabel('Date')).toHaveAttribute('aria-invalid', 'true')
    await expect(d).toBeVisible()
    expect(lastCall(api, 'POST', '/expenses')).toBeDefined()
  })

  test('negative: a category deleted meanwhile maps to the category field; a server error shows in the drawer', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await open(page, state)
    await page.getByRole('button', { name: 'Add expense' }).click()
    const d = drawer(page)
    await d.getByLabel('What was it for').fill('Printer ink')
    await fillMoney(d.getByLabel('Amount'), '3500')
    await d.getByLabel('Category').selectOption({ label: 'Other' })
    state.categories = state.categories.filter((c) => c.name !== 'Other')
    await d.getByRole('button', { name: 'Add expense' }).click()
    await expect(d.getByRole('alert').filter({ hasText: 'That category no longer exists' })).toBeVisible()

    api.override((req, route) => {
      if (req.method() !== 'POST' || !req.url().endsWith('/api/expenses')) return false
      void route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, code: 'INTERNAL', message: 'The server had a problem. Try again in a moment.' }) })
      return true
    })
    await d.getByLabel('Category').selectOption({ label: 'Software' })
    await d.getByRole('button', { name: 'Add expense' }).click()
    await expect(d.getByRole('alert').filter({ hasText: 'The server had a problem' })).toBeVisible()
    await expect(d).toBeVisible()
  })

  test('negative: a bad receipt file is refused before upload', async ({ page }) => {
    const api = await open(page, createFinanceState('OWNER'))
    await page.getByRole('button', { name: 'Add expense' }).click()
    const d = drawer(page)
    await d.getByTestId('receipts-file-input').setInputFiles({ name: 'receipt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
    await expect(d.getByRole('alert').filter({ hasText: 'isn’t a JPEG, PNG, WebP or AVIF image' })).toBeVisible()
    expect(lastCall(api, 'POST', '/uploads/sign')).toBeUndefined()
  })

  test('edit: change the amount and remove the receipt; the total follows', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await open(page, state)
    const before = sum(state)
    await row(page, 'Shop rent').click()
    const d = drawer(page)
    await expect(d).toBeVisible()
    await expect(d.getByLabel('What was it for')).toHaveValue('Shop rent')
    await expect(d.getByLabel('Amount')).toHaveValue('150,000')
    await expect(d.getByText('Added by a recurring expense.')).toBeVisible()
    await fillMoney(d.getByLabel('Amount'), '160000')
    await d.getByRole('button', { name: 'Remove' }).click()
    await d.getByLabel('Paid to (optional)').fill('')
    await d.getByRole('button', { name: 'Save changes' }).click()
    await expect(d).toBeHidden()

    const call = lastCall(api, 'PATCH', '/expenses/')!
    expect(call.body).toMatchObject({ amount: 160_000_00, receipt: null, vendor: '' })
    await expect(row(page, 'Shop rent')).toContainText('Rs 160,000')
    await expect(row(page, 'Shop rent').getByRole('link', { name: /Open receipt/ })).toHaveCount(0)
    await expect(total(page)).toHaveText(rs(before + 10_000_00))
    await expect(count(page)).toHaveText('60')
  })

  test('edit: moving an expense out of the filtered category drops it from that list', async ({ page }) => {
    const state = createFinanceState('OWNER')
    await open(page, state, '/expenses?category=cat-marketing')
    const n = state.expenses.filter((e) => e.category.name === 'Marketing').length
    await expect(count(page)).toHaveText(String(n))
    await page.getByRole('button', { name: 'Edit Facebook ads' }).click()
    await drawer(page).getByLabel('Category').selectOption({ label: 'Software' })
    await drawer(page).getByRole('button', { name: 'Save changes' }).click()
    await expect(row(page, 'Facebook ads')).toHaveCount(0)
    await expect(count(page)).toHaveText(String(n - 1))
  })

  test('delete asks first; cancel keeps it, confirm removes it and lowers the total', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await open(page, state)
    const before = sum(state)
    await page.getByRole('button', { name: 'Delete Facebook ads' }).click()
    const confirm = page.getByRole('dialog', { name: 'Delete expense?' })
    await expect(confirm).toContainText('Facebook ads')
    await expect(confirm).toContainText('Rs 25,000')
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(row(page, 'Facebook ads')).toBeVisible()
    expect(lastCall(api, 'DELETE', '/expenses/')).toBeUndefined()

    await page.getByRole('button', { name: 'Delete Facebook ads' }).click()
    await confirm.getByRole('button', { name: 'Delete expense' }).click()
    await expect(confirm).toBeHidden()
    await expect(row(page, 'Facebook ads')).toHaveCount(0)
    await expect(count(page)).toHaveText('59')
    await expect(total(page)).toHaveText(rs(before - 25_000_00))
  })

  test('delete from inside the edit drawer closes both', async ({ page }) => {
    await open(page, createFinanceState('OWNER'))
    await row(page, 'TCS courier charges').click()
    await drawer(page).getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('dialog', { name: 'Delete expense?' }).getByRole('button', { name: 'Delete expense' }).click()
    await expect(drawer(page)).toBeHidden()
    await expect(row(page, 'TCS courier charges')).toHaveCount(0)
  })

  test('the drawer opens with the filtered category already chosen', async ({ page }) => {
    await open(page, createFinanceState('OWNER'), '/expenses?category=cat-salaries')
    await page.getByRole('button', { name: 'Add expense' }).click()
    await expect(drawer(page).getByLabel('Category')).toHaveValue('cat-salaries')
    await page.keyboard.press('Escape')
    await expect(drawer(page)).toBeHidden()
  })
})
