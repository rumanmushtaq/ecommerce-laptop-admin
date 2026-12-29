import { expect, test, type Page } from '@playwright/test'
import { createFinanceState, fillMoney, lastCall, mockFinanceApi, rs, type FinanceState } from './finance-helpers'

/** Expense categories (CRUD with colour, NAME_TAKEN, IN_USE) and recurring expenses (CRUD, active switch, run now). */

const catRow = (page: Page, name: string) => page.getByRole('table', { name: 'Expense categories' }).getByRole('row').filter({ has: page.locator(`[data-category="${name}"]`) })
const recRow = (page: Page, title: string) => page.getByRole('table', { name: 'Recurring expenses' }).getByRole('row').filter({ hasText: title })

async function open(page: Page, state: FinanceState, path: string, heading: string) {
  const api = await mockFinanceApi(page, state)
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
  return api
}

test.describe('expense categories (mocked API)', () => {
  test('list with counts; the expenses count links to the filtered list; tabs move between sections', async ({ page }) => {
    const state = createFinanceState('ACCOUNTANT')
    await open(page, state, '/expenses/categories', 'Expense categories')
    await expect(page.getByText('8 categories')).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Expenses sections' }).getByRole('link', { name: 'Categories' })).toHaveAttribute('aria-current', 'page')
    const rentCount = state.expenses.filter((e) => e.category.name === 'Rent').length
    await expect(catRow(page, 'Rent')).toContainText('#ff7a1a', { ignoreCase: true })
    await catRow(page, 'Rent').getByRole('link', { name: `${rentCount} expenses in Rent` }).click()
    await expect(page).toHaveURL('/expenses?category=cat-rent')
    await expect(page.getByTestId('expense-count')).toHaveText(String(rentCount))

    await page.getByRole('navigation', { name: 'Expenses sections' }).getByRole('link', { name: 'Recurring' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Recurring expenses' })).toBeVisible()
  })

  test('add a category with a preset colour; it appears sorted and in the expense filter', async ({ page }) => {
    const api = await open(page, createFinanceState('OWNER'), '/expenses/categories', 'Expense categories')
    await page.getByRole('button', { name: 'Add category' }).click()
    const dialog = page.getByRole('dialog', { name: 'New expense category' })
    await dialog.getByLabel('Name').fill('Equipment repairs')
    await dialog.getByRole('button', { name: 'Use #34d399' }).click()
    await expect(dialog.getByLabel('Colour', { exact: true })).toHaveValue('#34d399')
    await dialog.getByRole('button', { name: 'Add category' }).click()
    await expect(dialog).toBeHidden()
    expect(lastCall(api, 'POST', '/expense-categories')?.body).toEqual({ name: 'Equipment repairs', color: '#34d399' })
    await expect(page.getByText('9 categories')).toBeVisible()
    const rows = page.getByRole('table', { name: 'Expense categories' }).getByRole('row')
    await expect(rows.nth(2)).toContainText('Equipment repairs') // after "Delivery & courier"

    await page.getByRole('navigation', { name: 'Expenses sections' }).getByRole('link', { name: 'Expenses' }).click()
    await expect(page.getByLabel('Category').locator('option', { hasText: 'Equipment repairs' })).toHaveCount(1)
  })

  test('validation: short name and a bad colour; NAME_TAKEN (any case) lands on the name field', async ({ page }) => {
    const api = await open(page, createFinanceState('OWNER'), '/expenses/categories', 'Expense categories')
    await page.getByRole('button', { name: 'Add category' }).click()
    const dialog = page.getByRole('dialog', { name: 'New expense category' })
    await dialog.getByLabel('Name').fill('R')
    await dialog.getByLabel('Colour', { exact: true }).fill('#12')
    await dialog.getByRole('button', { name: 'Add category' }).click()
    await expect(dialog.getByText('At least 2 characters')).toBeVisible()
    await expect(dialog.getByText('Use a colour like #ff7a1a')).toBeVisible()
    expect(lastCall(api, 'POST', '/expense-categories')).toBeUndefined()

    await dialog.getByLabel('Name').fill('rent')
    await dialog.getByLabel('Colour', { exact: true }).fill('#123456')
    await dialog.getByRole('button', { name: 'Add category' }).click()
    await expect(dialog.getByRole('alert').filter({ hasText: 'A category with this name already exists' })).toBeVisible()
    await expect(dialog.getByLabel('Name')).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByLabel('Name')).toBeFocused()
  })

  test('rename and recolour: the expense list shows the new name without a reload', async ({ page }) => {
    const api = await open(page, createFinanceState('OWNER'), '/expenses', 'Expenses')
    await expect(page.getByRole('row', { name: 'Edit Facebook ads', exact: true })).toContainText('Marketing')
    await page.getByRole('navigation', { name: 'Expenses sections' }).getByRole('link', { name: 'Categories' }).click()
    await page.getByRole('button', { name: 'Edit Marketing', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Edit Marketing' })
    await expect(dialog.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    await dialog.getByLabel('Name').fill('Ads & promotion')
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog).toBeHidden()
    expect(lastCall(api, 'PATCH', '/expense-categories/cat-marketing')?.body).toEqual({ name: 'Ads & promotion' })
    await expect(catRow(page, 'Ads & promotion')).toBeVisible()

    await page.getByRole('navigation', { name: 'Expenses sections' }).getByRole('link', { name: 'Expenses' }).click()
    await expect(page.getByRole('row', { name: 'Edit Facebook ads', exact: true })).toContainText('Ads & promotion')
  })

  test('delete: an unused category goes; a used one explains IN_USE and stays', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await open(page, state, '/expenses/categories', 'Expense categories')
    await page.getByRole('button', { name: 'Delete Other' }).click()
    const confirm = page.getByRole('dialog', { name: 'Delete category?' })
    await expect(confirm).toContainText('Nothing uses it.')
    await confirm.getByRole('button', { name: 'Delete category' }).click()
    await expect(confirm).toBeHidden()
    await expect(catRow(page, 'Other')).toHaveCount(0)
    await expect(page.getByText('7 categories')).toBeVisible()

    await page.getByRole('button', { name: 'Delete Rent' }).click()
    await expect(confirm).toContainText('Move them to another category first.')
    await confirm.getByRole('button', { name: 'Delete category' }).click()
    await expect(confirm.getByRole('alert')).toContainText("still has expenses or recurring expenses, so it can't be deleted")
    await expect(confirm.getByRole('button', { name: 'Delete category' })).toHaveCount(0)
    await confirm.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(catRow(page, 'Rent')).toBeVisible()
    expect(api.calls.filter((c) => c.method === 'DELETE')).toHaveLength(2)
  })

  test('empty: no categories yet', async ({ page }) => {
    const state = createFinanceState('OWNER')
    state.categories = []
    state.expenses = []
    state.recurring = []
    await open(page, state, '/expenses/categories', 'Expense categories')
    await expect(page.getByText('No categories yet')).toBeVisible()
  })
})

test.describe('recurring expenses (mocked API)', () => {
  test('list: monthly total, next run, paused rows', async ({ page }) => {
    const state = createFinanceState('ACCOUNTANT')
    await open(page, state, '/expenses/recurring', 'Recurring expenses')
    const active = state.recurring.filter((r) => r.active)
    await expect(page.getByText(`${active.length} active · ${rs(active.reduce((s, r) => s + r.amount, 0))} a month`)).toBeVisible()
    await expect(recRow(page, 'Shop rent')).toContainText('on the 1st')
    await expect(recRow(page, 'Adobe subscription')).toContainText('on the 31st')
    await expect(recRow(page, 'Adobe subscription').getByTestId('next-run')).toHaveText('Paused')
    await expect(recRow(page, 'Adobe subscription').getByRole('switch', { name: 'Active: Adobe subscription' })).toHaveAttribute('aria-checked', 'false')
    await expect(recRow(page, 'Cleaner salary')).toContainText('Not yet')
  })

  test('active switch pauses at once and sends only { active }', async ({ page }) => {
    const api = await open(page, createFinanceState('OWNER'), '/expenses/recurring', 'Recurring expenses')
    const sw = page.getByRole('switch', { name: 'Active: Shop rent' })
    await expect(sw).toHaveAttribute('aria-checked', 'true')
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'false')
    await expect(recRow(page, 'Shop rent').getByTestId('next-run')).toHaveText('Paused')
    expect(lastCall(api, 'PATCH', '/recurring-expenses/rec-rent')?.body).toEqual({ active: false })
  })

  test('negative: the switch goes back when the API refuses', async ({ page }) => {
    const api = await open(page, createFinanceState('OWNER'), '/expenses/recurring', 'Recurring expenses')
    api.override((req, route) => {
      if (req.method() !== 'PATCH') return false
      void route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, code: 'INTERNAL', message: 'Could not save.' }) })
      return true
    })
    const sw = page.getByRole('switch', { name: 'Active: PTCL internet' })
    await sw.click()
    await expect(recRow(page, 'PTCL internet').getByRole('alert')).toHaveText('Could not save.')
    await expect(sw).toHaveAttribute('aria-checked', 'true')
  })

  test('add: validation for empty and out-of-range numbers, then a happy create', async ({ page }) => {
    const api = await open(page, createFinanceState('OWNER'), '/expenses/recurring', 'Recurring expenses')
    await page.getByRole('button', { name: 'Add recurring' }).click()
    const dialog = page.getByRole('dialog', { name: 'New recurring expense' })
    await dialog.getByRole('button', { name: 'Add recurring expense' }).click()
    await expect(dialog.getByText('At least 2 characters')).toBeVisible()
    await expect(dialog.getByText('Enter an amount')).toBeVisible()
    await expect(dialog.getByRole('alert').filter({ hasText: '1 to 31' })).toBeVisible()
    await expect(dialog.getByRole('alert').filter({ hasText: 'Choose a category' })).toBeVisible()

    await dialog.getByLabel('Title').fill('Security guard')
    await fillMoney(dialog.getByLabel('Amount each month'), '32000')
    await dialog.getByLabel('Day of the month').fill('32')
    await dialog.getByLabel('Category').selectOption({ label: 'Salaries' })
    await dialog.getByRole('button', { name: 'Add recurring expense' }).click()
    await expect(dialog.getByRole('alert').filter({ hasText: '1 to 31' })).toBeVisible()
    expect(lastCall(api, 'POST', '/recurring-expenses')).toBeUndefined()

    await dialog.getByLabel('Day of the month').fill('30')
    await expect(dialog.getByText('Short months use their last day.')).toBeVisible()
    await dialog.getByLabel('Paid by').selectOption({ label: 'Cash' })
    await dialog.getByRole('button', { name: 'Add recurring expense' }).click()
    await expect(dialog).toBeHidden()
    expect(lastCall(api, 'POST', '/recurring-expenses')?.body).toEqual({
      title: 'Security guard',
      amount: 32_000_00,
      dayOfMonth: 30,
      categoryId: 'cat-salaries',
      paymentMethod: 'CASH',
      active: true,
    })
    await expect(recRow(page, 'Security guard')).toContainText('on the 30th')
    await expect(recRow(page, 'Security guard')).toContainText('Rs 32,000')
  })

  test('edit sends only what changed; delete keeps the expenses it added', async ({ page }) => {
    const state = createFinanceState('OWNER')
    const api = await open(page, state, '/expenses/recurring', 'Recurring expenses')
    await page.getByRole('button', { name: 'Edit Shop rent' }).click()
    const dialog = page.getByRole('dialog', { name: 'Edit Shop rent' })
    await fillMoney(dialog.getByLabel('Amount each month'), '165000')
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog).toBeHidden()
    expect(lastCall(api, 'PATCH', '/recurring-expenses/rec-rent')?.body).toEqual({ amount: 165_000_00 })
    await expect(recRow(page, 'Shop rent')).toContainText('Rs 165,000')

    await page.getByRole('button', { name: 'Delete Shop rent' }).click()
    const confirm = page.getByRole('dialog', { name: 'Delete recurring expense?' })
    await expect(confirm).toContainText('Expenses it already added stay in the list.')
    await confirm.getByRole('button', { name: 'Delete' }).click()
    await expect(recRow(page, 'Shop rent')).toHaveCount(0)
    expect(state.expenses.some((e) => e.title === 'Shop rent')).toBe(true)
  })

  test('run now: shows what was added, the expense list has it; a second run adds nothing', async ({ page }) => {
    const state = createFinanceState('ACCOUNTANT')
    await open(page, state, '/expenses/recurring', 'Recurring expenses')
    await page.getByRole('button', { name: 'Run now' }).click()
    const result = page.getByRole('dialog', { name: 'Added 2 expenses' })
    await expect(result).toBeVisible()
    const added = result.getByRole('list', { name: 'Expenses added' }).getByRole('listitem')
    await expect(added).toHaveCount(2)
    await expect(result).toContainText('PTCL internet')
    await expect(result).toContainText('Rs 6,500')
    await expect(result).toContainText('Cleaner salary')
    await expect(result).toContainText('Rs 25,000')
    await result.getByRole('link', { name: 'View expenses' }).click()
    await expect(page.getByTestId('expense-count')).toHaveText('62')
    // Dated the 1st: late in the month it is too far down the newest-first list to be rendered, so search for it
    await page.getByLabel('Search expenses').fill('Cleaner salary')
    await expect(page.getByRole('row', { name: 'Edit Cleaner salary', exact: true })).toBeVisible()

    await page.getByRole('navigation', { name: 'Expenses sections' }).getByRole('link', { name: 'Recurring' }).click()
    await expect(recRow(page, 'Cleaner salary')).not.toContainText('Not yet')
    await page.getByRole('button', { name: 'Run now' }).click()
    const none = page.getByRole('dialog', { name: 'Nothing was due' })
    await expect(none).toBeVisible()
    await none.getByRole('button', { name: 'Done' }).click()
    await expect(none).toBeHidden()
  })

  test('empty: no recurring expenses', async ({ page }) => {
    const state = createFinanceState('OWNER')
    state.recurring = []
    await open(page, state, '/expenses/recurring', 'Recurring expenses')
    await expect(page.getByText('No recurring expenses')).toBeVisible()
    await expect(page.getByText('0 active · Rs 0 a month')).toBeVisible()
  })
})
