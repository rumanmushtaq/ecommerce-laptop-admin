import { expect, test, type Page } from '@playwright/test'
import fs from 'node:fs'
import { pngFile } from './catalog-helpers'
import { db, disconnectDb } from './db'
import { addDays, addMonths, fillMoney, rs, thisMonth, today } from './finance-helpers'
import { USERS } from './fixtures'
import { CSRF, signIn } from './helpers'
import { phase4Blocker } from './returns-helpers'

/**
 * Expenses, recurring expenses, the dashboard and the profit report against the real API (noctis-api/dist on
 * noctis_test). Everything a test makes is named "E2E <run> …" and removed afterwards. Skips itself, with the
 * reason, until the backend has the phase 5 routes and tables. UI-only cases are in the mocked specs.
 */

const RUN = `E2E ${Date.now().toString(36).toUpperCase()}`
let blocker: string | null = null

test.beforeAll(async () => {
  blocker = await phase4Blocker(
    ['/expense-categories', '/expenses', '/recurring-expenses/run'],
    ['/expenses', '/reports/dashboard', '/reports/profit'],
    ['ExpenseCategory', 'Expense', 'RecurringExpense'],
  )
})

test.afterAll(async () => {
  if (!blocker) {
    const prisma = db()
    const cats: { id: string }[] = await prisma.expenseCategory.findMany({ where: { name: { startsWith: RUN } }, select: { id: true } })
    const ids = cats.map((c) => c.id)
    await prisma.expense.deleteMany({ where: { OR: [{ categoryId: { in: ids } }, { title: { startsWith: RUN } }] } })
    await prisma.recurringExpense.deleteMany({ where: { categoryId: { in: ids } } })
    await prisma.expenseCategory.deleteMany({ where: { id: { in: ids } } })
  }
  await disconnectDb()
})

test.beforeEach(() => {
  test.skip(Boolean(blocker), blocker ?? '')
})

async function apiCategory(page: Page, name: string, color = '#38bdf8') {
  const res = await page.request.post('/api/expense-categories', { headers: CSRF, data: { name: `${RUN} ${name}`, color } })
  expect(res.status(), await res.text()).toBe(201)
  return (await res.json()) as { id: string; name: string }
}

async function apiExpense(page: Page, categoryId: string, title: string, amount: number, date = today()) {
  const res = await page.request.post('/api/expenses', {
    headers: CSRF,
    data: { categoryId, title: `${RUN} ${title}`, amount, date, paymentMethod: 'CASH' },
  })
  expect(res.status(), await res.text()).toBe(201)
  return (await res.json()) as { id: string; title: string }
}

const row = (page: Page, title: string) => page.getByRole('row', { name: `Edit ${title}`, exact: true })

test.describe('money screens (real API)', () => {
  test('ACCOUNTANT: add an expense with a receipt, filter, edit, export and delete it', async ({ page }) => {
    await signIn(page, USERS.accountant)
    const cat = await apiCategory(page, 'Packaging')
    await page.goto('/expenses')
    await expect(page.getByRole('heading', { level: 1, name: 'Expenses' })).toBeVisible()

    await page.getByRole('button', { name: 'Add expense' }).click()
    const d = page.getByRole('dialog', { name: 'Add expense' })
    const title = `${RUN} Bubble wrap`
    await d.getByLabel('What was it for').fill(title)
    await fillMoney(d.getByLabel('Amount'), '4250.50')
    await d.getByLabel('Category').selectOption({ label: cat.name })
    await d.getByLabel('Paid by').selectOption({ label: 'Easypaisa' })
    await d.getByLabel('Paid to (optional)').fill('Karachi Packaging Co.')
    await d.getByTestId('receipts-file-input').setInputFiles(pngFile('receipt.png'))
    await expect(d.getByRole('img', { name: 'Receipt photo preview' })).toBeVisible()
    await d.getByRole('button', { name: 'Add expense' }).click()
    await expect(d).toBeHidden()
    await expect(row(page, title)).toContainText('Rs 4,250.50')
    await expect(row(page, title).getByRole('link', { name: `Open receipt for ${title}` })).toBeVisible()

    const stored = await db().expense.findFirstOrThrow({ where: { title } })
    expect(stored.amount).toBe(4_250_50)
    expect(stored.paymentMethod).toBe('EASYPAISA')
    expect(stored.receiptUrl).toBeTruthy()

    // The category filter goes through the API and the URL
    await page.getByLabel('Category').selectOption({ label: cat.name })
    await expect(page).toHaveURL(new RegExp(`category=${cat.id}`))
    await expect(page.getByTestId('expense-count')).toHaveText('1')
    await expect(page.getByTestId('expense-total')).toHaveText('Rs 4,250.50')

    // Edit: new amount, receipt removed
    await row(page, title).click()
    const e = page.getByRole('dialog', { name: 'Edit expense' })
    await fillMoney(e.getByLabel('Amount'), '5000')
    await e.getByRole('button', { name: 'Remove' }).click()
    await e.getByRole('button', { name: 'Save changes' }).click()
    await expect(e).toBeHidden()
    await expect(row(page, title)).toContainText('Rs 5,000')
    await expect(page.getByTestId('expense-total')).toHaveText('Rs 5,000')
    const edited = await db().expense.findFirstOrThrow({ where: { title } })
    expect(edited.amount).toBe(5_000_00)
    expect(edited.receiptUrl).toBeNull()

    // CSV with the same filter
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export CSV' }).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/\.csv$/)
    const csv = fs.readFileSync((await file.path())!, 'utf8')
    expect(csv.split(/\r?\n/)[0]).toContain('Date,Title,Category,Amount (Rs),Payment method,Vendor,Note,Receipt')
    expect(csv).toContain('Bubble wrap')

    // Delete
    await page.getByRole('button', { name: `Delete ${title}` }).click()
    await page.getByRole('dialog', { name: 'Delete expense?' }).getByRole('button', { name: 'Delete expense' }).click()
    await expect(row(page, title)).toHaveCount(0)
    await expect(page.getByText('No expenses match')).toBeVisible()
    expect(await db().expense.count({ where: { title } })).toBe(0)
  })

  test('ACCOUNTANT: a future date is refused by the API and shown under the date field', async ({ page }) => {
    await signIn(page, USERS.accountant)
    const cat = await apiCategory(page, 'Rent')
    await page.goto('/expenses')
    await page.getByRole('button', { name: 'Add expense' }).click()
    const d = page.getByRole('dialog', { name: 'Add expense' })
    await d.getByLabel('What was it for').fill(`${RUN} Advance rent`)
    await fillMoney(d.getByLabel('Amount'), '150000')
    await d.getByLabel('Category').selectOption({ label: cat.name })
    await d.getByLabel('Date').fill(addDays(today(), 10))
    await d.getByRole('button', { name: 'Add expense' }).click()
    await expect(d.getByLabel('Date')).toHaveAttribute('aria-invalid', 'true')
    await expect(d).toBeVisible()
    expect(await db().expense.count({ where: { title: `${RUN} Advance rent` } })).toBe(0)
  })

  test('OWNER: categories — add, NAME_TAKEN in any case, IN_USE on delete, unused delete', async ({ page }) => {
    await signIn(page, USERS.owner)
    await page.goto('/expenses/categories')
    await expect(page.getByRole('heading', { level: 1, name: 'Expense categories' })).toBeVisible()

    await page.getByRole('button', { name: 'Add category' }).click()
    const dialog = page.getByRole('dialog', { name: 'New expense category' })
    const name = `${RUN} Generator fuel`
    await dialog.getByLabel('Name').fill(name)
    await dialog.getByRole('button', { name: 'Use #34d399' }).click()
    await dialog.getByRole('button', { name: 'Add category' }).click()
    await expect(dialog).toBeHidden()
    const created = await db().expenseCategory.findFirstOrThrow({ where: { name } })
    expect(created.color.toLowerCase()).toBe('#34d399')

    await page.getByRole('button', { name: 'Add category' }).click()
    await dialog.getByLabel('Name').fill(name.toUpperCase())
    await dialog.getByRole('button', { name: 'Add category' }).click()
    await expect(dialog.getByLabel('Name')).toHaveAttribute('aria-invalid', 'true')
    await dialog.getByRole('button', { name: 'Cancel' }).click()

    // Used by an expense: IN_USE
    await apiExpense(page, created.id, 'Diesel', 12_000_00)
    await page.reload()
    await page.getByRole('button', { name: `Delete ${name}`, exact: true }).click()
    const confirm = page.getByRole('dialog', { name: 'Delete category?' })
    await confirm.getByRole('button', { name: 'Delete category' }).click()
    await expect(confirm.getByRole('alert')).toContainText("can't be deleted")
    await confirm.getByRole('button', { name: 'Close', exact: true }).click()
    expect(await db().expenseCategory.count({ where: { id: created.id } })).toBe(1)

    // Unused: goes
    const spare = await apiCategory(page, 'Spare')
    await page.reload()
    await page.getByRole('button', { name: `Delete ${spare.name}`, exact: true }).click()
    await confirm.getByRole('button', { name: 'Delete category' }).click()
    await expect(confirm).toBeHidden()
    expect(await db().expenseCategory.count({ where: { id: spare.id } })).toBe(0)
  })

  test('ACCOUNTANT: recurring — run now adds what is due once; pause shows "Paused"', async ({ page }) => {
    await signIn(page, USERS.accountant)
    const cat = await apiCategory(page, 'Utilities')
    const month = thisMonth()
    // Due on the 1st and last added last month: the next run adds it
    const due = await db().recurringExpense.create({
      data: { categoryId: cat.id, title: `${RUN} PTCL internet`, amount: 6_500_00, dayOfMonth: 1, paymentMethod: 'JAZZCASH', active: true, lastRunOn: new Date(`${addMonths(month, -1)}-01T00:00:00Z`) },
    })
    await page.goto('/expenses/recurring')
    await expect(page.getByRole('heading', { level: 1, name: 'Recurring expenses' })).toBeVisible()
    const recRow = page.getByRole('table', { name: 'Recurring expenses' }).getByRole('row').filter({ hasText: due.title })
    await expect(recRow).toContainText('on the 1st')

    await page.getByRole('button', { name: 'Run now' }).click()
    const result = page.getByRole('dialog', { name: /^Added \d+ expenses?$/ })
    await expect(result).toContainText(due.title)
    await expect(result).toContainText(rs(6_500_00))
    await result.getByRole('button', { name: 'Done' }).click()
    const made = await db().expense.findMany({ where: { recurringId: due.id } })
    expect(made).toHaveLength(1)
    expect(made[0].createdById).toBeNull()

    // A second run the same day adds nothing more for this row
    await page.getByRole('button', { name: 'Run now' }).click()
    const second = page.getByRole('dialog', { name: /^(Nothing was due|Added \d+ expenses?)$/ })
    await expect(second).toBeVisible()
    await expect(second).not.toContainText(due.title)
    await second.getByRole('button', { name: 'Done' }).click()
    expect(await db().expense.count({ where: { recurringId: due.id } })).toBe(1)

    // Pause
    await recRow.getByRole('switch', { name: `Active: ${due.title}` }).click()
    await expect(recRow.getByTestId('next-run')).toHaveText('Paused')
    await expect.poll(async () => (await db().recurringExpense.findUniqueOrThrow({ where: { id: due.id } })).active).toBe(false)

    // Create through the form: after its day this month, so not back-filled
    await page.getByRole('button', { name: 'Add recurring' }).click()
    const dialog = page.getByRole('dialog', { name: 'New recurring expense' })
    await dialog.getByLabel('Title').fill(`${RUN} Security guard`)
    await fillMoney(dialog.getByLabel('Amount each month'), '32000')
    await dialog.getByLabel('Day of the month').fill('1')
    await dialog.getByLabel('Category').selectOption({ label: cat.name })
    await dialog.getByRole('button', { name: 'Add recurring expense' }).click()
    await expect(dialog).toBeHidden()
    const guard = await db().recurringExpense.findFirstOrThrow({ where: { title: `${RUN} Security guard` } })
    expect(guard.lastRunOn).not.toBeNull()
  })

  test('dashboard: owner sees profit and expenses; manager neither; staff none', async ({ page }) => {
    await signIn(page, USERS.owner)
    const cat = await apiCategory(page, 'Dashboard')
    await apiExpense(page, cat.id, 'Dashboard check', 1_234_00)
    await page.goto('/?days=7')
    await expect(page.getByTestId('stat-revenue')).toBeVisible()
    await expect(page.getByTestId('stat-gross-profit')).toBeVisible()
    const api = (await (await page.request.get('/api/reports/dashboard?days=7')).json()) as { revenue: number; expenses: number }
    await expect(page.getByTestId('stat-revenue')).toContainText(rs(api.revenue))
    await expect(page.getByTestId('stat-expenses')).toContainText(rs(api.expenses))
    expect(api.expenses).toBeGreaterThanOrEqual(1_234_00)

    await signIn(page, USERS.manager)
    await page.goto('/')
    await expect(page.getByTestId('stat-revenue')).toBeVisible()
    await expect(page.getByTestId('stat-gross-profit')).toHaveCount(0)
    await expect(page.getByTestId('stat-expenses')).toHaveCount(0)
    const managerView = (await (await page.request.get('/api/reports/dashboard?days=30')).json()) as Record<string, unknown>
    expect(managerView).not.toHaveProperty('grossProfit')
    expect(managerView).not.toHaveProperty('expenses')
    await page.goto('/expenses')
    await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
    expect((await page.request.get('/api/expenses')).status()).toBe(403)

    await signIn(page, USERS.staff)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Open now' })).toBeVisible()
    await expect(page.getByTestId('stat-revenue')).toHaveCount(0)
    expect((await page.request.get('/api/reports/dashboard')).status()).toBe(403)
  })

  test('profit report: matches the API for this month; CSV has a total row; manager is refused', async ({ page }) => {
    await signIn(page, USERS.accountant)
    const cat = await apiCategory(page, 'Report')
    await apiExpense(page, cat.id, 'Report check', 2_500_00)
    await page.goto('/reports')
    await expect(page.getByRole('heading', { level: 1, name: 'Profit & loss' })).toBeVisible()
    const table = page.getByRole('table', { name: 'Profit and loss by month' })
    await expect(table.locator('tbody tr')).toHaveCount(12)
    await expect(table.locator('tbody tr').first()).toHaveAttribute('data-month', thisMonth())

    const report = (await (await page.request.get(`/api/reports/profit?to=${thisMonth()}&months=12`)).json()) as {
      totals: { netProfit: number; expenses: number }
      expensesByCategory: { name: string; amount: number }[]
    }
    expect(report.totals.expenses).toBeGreaterThanOrEqual(2_500_00)
    await expect(page.getByTestId('net-profit')).toHaveText(rs(report.totals.netProfit))
    await expect(page.getByTestId('totals-row')).toContainText(rs(report.totals.expenses))
    await expect(page.getByTestId('category-share').filter({ hasText: cat.name })).toContainText(rs(2_500_00))

    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download CSV' }).click()
    const lines = fs.readFileSync((await (await download).path())!, 'utf8').trim().split(/\r?\n/)
    expect(lines).toHaveLength(14)
    expect(lines.at(-1)).toMatch(/^"?Total/)

    await signIn(page, USERS.manager)
    await page.goto('/reports')
    await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
    expect((await page.request.get('/api/reports/profit')).status()).toBe(403)
  })
})
