import { expect, request as playwrightRequest, test, type Page } from '@playwright/test'
import type { CategoryNode } from '../src/shared'
import { API_NOT_BUILT, API_URL, apiBuilt } from './env'
import { USERS } from './fixtures'
import { CSRF, signIn } from './helpers'

/** Sheet upload against the real API. Codes and categories carry a per-run suffix, so runs never clash. */
const RUN = Date.now().toString(36).slice(-5).toUpperCase()
const { owner, staff } = USERS

const csv = (rows: string[][], name = 'products.csv') => ({
  name,
  mimeType: 'text/csv',
  buffer: Buffer.from(rows.map((r) => r.map((v) => `"${v.replaceAll('"', '""')}"`).join(',')).join('\r\n')),
})
const HEAD = ['Product Name', 'Category', 'Website Price (Rs)', 'Stock Status', 'Description', 'Main Image URL', 'Product Code', 'Notes']
const upload = (page: Page, file: ReturnType<typeof csv>) => page.getByLabel('Product sheet').setInputFiles(file)

test.describe('sheet upload', () => {
  test.skip(!apiBuilt, API_NOT_BUILT)

  test('preview, category matching, import, and a second upload that adds nothing', async ({ page }) => {
    const api = await playwrightRequest.newContext({ baseURL: API_URL, extraHTTPHeaders: CSRF })
    await api.post('/auth/login', { data: { email: owner.email, password: owner.password } })
    const parent = (await (await api.post('/catalog/categories', { data: { name: `Power ${RUN}` } })).json()) as CategoryNode
    await api.post('/catalog/subcategories', { data: { categoryId: parent.id, name: `Power Banks ${RUN}` } })

    const file = csv([
      HEAD,
      [`Good bank ${RUN}`, `Power Bank ${RUN}`, 'Rs 4,500', 'In Stock', 'A 20000mAh power bank with fast charging.', 'https://example.com/a.jpg', `G-${RUN}`, 'x'],
      [`No price ${RUN}`, `Power Bank ${RUN}`, '', 'Out of Stock', 'A power bank that has no price yet.', 'https://example.com/b.jpg', `N-${RUN}`, ''],
      [`Lamp ${RUN}`, `Desk Lamps ${RUN}`, '900', '7', 'A bright lamp for the desk.', 'https://example.com/c.jpg', `L-${RUN}`, ''],
      [`Bad price ${RUN}`, `Power Bank ${RUN}`, 'ask us', 'In Stock', 'Some description here.', '', `B-${RUN}`, ''],
      [`Twin ${RUN}`, `Power Bank ${RUN}`, '100', '1', 'Some description here.', '', `G-${RUN}`, ''],
    ])
    await signIn(page, owner)
    await page.goto('/products')
    await page.getByRole('link', { name: 'Upload sheet' }).click()
    await upload(page, file)

    const table = page.getByRole('table', { name: 'Products in your sheet' })
    await expect(table.getByText('Price “ask us” is not a number')).toBeVisible()
    await expect(table.getByText('Same product code as row 2')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Problem 2' })).toBeVisible()
    await expect(page.getByText('Columns not used: Notes')).toBeVisible()
    // "Power Bank" finds the shop's "Power Banks"; the lamps have no home yet
    await expect(page.getByLabel(`Shop category for Power Bank ${RUN}`).locator('option:checked')).toHaveText(`Power Banks ${RUN}`)
    await expect(page.getByLabel(`Shop category for Desk Lamps ${RUN}`)).toHaveValue('new')
    await page.getByLabel(/Quantity when the sheet only says/).fill('12')

    await page.getByRole('button', { name: 'Add 3 products' }).click()
    await expect(page.getByRole('heading', { name: '3 products added' })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'products added' })).toContainText('2 are on the website now, or within a minute. 1 is hidden until you add a price or photo. 2 rows had a problem and were not added.')

    const listed = (await (await api.get(`/products?q=${RUN}`)).json()) as { items: { name: string; status: string; stock: number; priceFrom: number; category: { name: string }; subcategory: { name: string } }[] }
    expect(listed.items.map((p) => [p.name, p.status, p.stock, p.priceFrom, p.category.name, p.subcategory.name]).sort()).toEqual([
      [`Good bank ${RUN}`, 'ACTIVE', 12, 450_000, `Power ${RUN}`, `Power Banks ${RUN}`],
      [`Lamp ${RUN}`, 'ACTIVE', 7, 90_000, `Desk Lamps ${RUN}`, 'General'],
      [`No price ${RUN}`, 'DRAFT', 0, 0, `Power ${RUN}`, `Power Banks ${RUN}`],
    ])

    await page.getByRole('button', { name: 'Upload another sheet' }).click()
    await upload(page, file)
    await expect(page.getByRole('button', { name: 'Already in shop 3' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add 0 products' })).toBeDisabled()
    await api.dispose()
  })

  test('a failure half-way says so and continues without adding anything twice', async ({ page }) => {
    await signIn(page, owner)
    await page.goto('/products/import')
    const rows = Array.from({ length: 60 }, (_, i) => [`Cable ${i} ${RUN}`, `Cables ${RUN}`, '250', '5', 'A strong cable for everyday use.', 'https://example.com/a.jpg', `C${i}-${RUN}`, ''])
    await upload(page, csv([HEAD, ...rows]))
    let calls = 0
    await page.route('**/api/products/import', (route) => (++calls === 2 ? route.abort() : route.continue()))
    await page.getByRole('button', { name: 'Add 60 products' }).click()
    await expect(page.locator('p[role=alert]')).toContainText('50 products were added, then it stopped.')
    await page.getByRole('button', { name: 'Add 10 products' }).click()
    await expect(page.getByRole('heading', { name: '10 products added' })).toBeVisible()
    const list = (await (await page.request.get(`/api/products?q=Cable&pageSize=1&sort=name:asc`)).json()) as { total: number }
    expect(list.total).toBeGreaterThanOrEqual(60)
    const cats = (await (await page.request.get('/api/catalog/categories')).json()) as { items: CategoryNode[] }
    expect(cats.items.filter((c) => c.name === `Cables ${RUN}`)).toHaveLength(1)
  })

  test('wrong files get a clear message', async ({ page }) => {
    await signIn(page, owner)
    await page.goto('/products/import')
    const alert = page.locator('p[role=alert]')
    await upload(page, { name: 'old.xls', mimeType: '', buffer: Buffer.from('x') })
    await expect(alert).toContainText('save it as .xlsx')
    await upload(page, { name: 'broken.xlsx', mimeType: '', buffer: Buffer.from('not a zip') })
    await expect(alert).toContainText('could not be read')
    await upload(page, csv([['Product Name', 'Category'], ['A', 'B']]))
    await expect(alert).toContainText('Missing columns: Product Code, Price')
    await upload(page, csv([HEAD]))
    await expect(alert).toContainText('no products')
  })

  test('staff cannot open it', async ({ page }) => {
    await signIn(page, staff)
    await page.goto('/products')
    await expect(page.getByRole('heading', { name: 'Products', level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Upload sheet' })).toHaveCount(0)
    await page.goto('/products/import')
    await expect(page.getByLabel('Product sheet')).toHaveCount(0)
  })
})
