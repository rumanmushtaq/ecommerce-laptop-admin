import { expect, request as playwrightRequest, test, type APIRequestContext, type Page } from '@playwright/test'
import type { BrandDto, CategoryNode, ProductDetail } from '../src/shared'
import { pngFile } from './catalog-helpers'
import { API_NOT_BUILT, API_URL, apiBuilt } from './env'
import { USERS } from './fixtures'
import { apiHasRoute, CSRF, signIn } from './helpers'

/**
 * Catalog flows against the real API (noctis-api/dist on :4100, noctis_test). Skipped with a reason while
 * the backend's phase-2 routes are not in dist yet. Names carry a per-run suffix, so runs never clash.
 */

const { owner, manager, staff } = USERS
const RUN = Date.now().toString(36).slice(-5)
const ROUTES = ['/catalog/categories', '/catalog/brands', '/catalog/attributes', '/products', '/uploads/sign']
let missing: string[] = []

async function ownerApi(): Promise<APIRequestContext> {
  const api = await playwrightRequest.newContext({ baseURL: API_URL, extraHTTPHeaders: CSRF })
  const res = await api.post('/auth/login', { data: { email: owner.email, password: owner.password } })
  expect(res.status(), 'owner API sign-in').toBe(200)
  return api
}

/** Category + subcategory + one SELECT spec + brand, made through the API for the product flows. */
async function seedCatalog(api: APIRequestContext, tag: string) {
  const category = (await (await api.post('/catalog/categories', { data: { name: `E2E Laptops ${tag}` } })).json()) as CategoryNode
  const parent = (await (
    await api.post('/catalog/subcategories', { data: { categoryId: category.id, name: `E2E Gaming ${tag}` } })
  ).json()) as CategoryNode
  const attribute = await (
    await api.post('/catalog/attributes', {
      data: { categoryId: category.id, name: 'Memory', key: 'memory', type: 'SELECT', options: ['16 GB', '32 GB'] },
    })
  ).json()
  const brand = (await (await api.post('/catalog/brands', { data: { name: `E2E Brand ${tag}` } })).json()) as BrandDto
  return { category, sub: parent.subcategories[0]!, attribute, brand }
}

test.describe('catalog with the real API', () => {
  test.skip(!apiBuilt, API_NOT_BUILT)

  test.beforeAll(async () => {
    missing = []
    for (const route of ROUTES) if (!(await apiHasRoute(route))) missing.push(route)
  })

  test.beforeEach(() => {
    test.skip(missing.length > 0, `backend catalog routes not built yet (404 for POST ${missing.join(', ')}); rebuild noctis-api dist`)
  })

  test('owner creates a category with an image (local upload), a subcategory and a SELECT spec; SLUG_TAKEN and IN_USE', async ({ page }) => {
    await signIn(page, owner)
    await page.goto('/categories')
    await page.getByRole('button', { name: 'New category' }).click()
    let dialog = page.getByRole('dialog', { name: 'New category' })
    const name = `E2E Chairs ${RUN}`
    await dialog.getByLabel('Name').fill(name)
    await expect(dialog.getByTestId('slug-preview')).toHaveText(`noctis.pk/e2e-chairs-${RUN} (from the name)`)
    const uploaded = page.waitForResponse((r) => r.url().endsWith('/api/uploads/local') && r.request().method() === 'POST')
    await dialog.getByTestId('categories-file-input').setInputFiles(pngFile('chair.png'))
    expect((await uploaded).status()).toBe(201)
    await expect(dialog.getByRole('img', { name: 'Image preview' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Create category' }).click()
    await expect(dialog).toBeHidden()
    const item = page.getByRole('list', { name: 'Categories' }).getByRole('listitem', { name, exact: true })
    await expect(item).toContainText(`/e2e-chairs-${RUN}`)
    await item.scrollIntoViewIfNeeded() // pictures load once they are near the screen
    await expect(item.locator('img').first()).toHaveAttribute('src', /\/api\/uploads\/categories\//)
    // the stored file is served back
    const src = await item.locator('img').first().getAttribute('src')
    expect((await page.request.get(src!)).status()).toBe(200)

    // SLUG_TAKEN
    await page.getByRole('button', { name: 'New category' }).click()
    dialog = page.getByRole('dialog', { name: 'New category' })
    await dialog.getByLabel('Name').fill(`Other ${RUN}`)
    await dialog.getByLabel('Slug (optional)').fill(`e2e-chairs-${RUN}`)
    await dialog.getByRole('button', { name: 'Create category' }).click()
    await expect(dialog.getByLabel('Slug (optional)')).toHaveAttribute('aria-invalid', 'true')
    await dialog.getByRole('button', { name: 'Cancel' }).click()

    // subcategory
    await page.getByRole('button', { name: `Add subcategory to ${name}` }).click()
    dialog = page.getByRole('dialog', { name: 'New subcategory' })
    await dialog.getByLabel('Name').fill('Office Chairs')
    await dialog.getByRole('button', { name: 'Add subcategory' }).click()
    await expect(item.getByRole('listitem', { name: 'Office Chairs' })).toBeVisible()

    // SELECT spec
    await item.getByRole('button', { name: 'Specs' }).click()
    await page.getByRole('region', { name: `${name} specs` }).getByRole('button', { name: 'Add spec' }).click()
    dialog = page.getByRole('dialog', { name: 'New spec' })
    await dialog.getByLabel('Name').fill('Material')
    await dialog.getByLabel('Type').selectOption('SELECT')
    for (const option of ['Mesh', 'Leather']) {
      await dialog.getByLabel('Options', { exact: true }).fill(option)
      await dialog.getByLabel('Options', { exact: true }).press('Enter')
    }
    await dialog.getByRole('button', { name: 'Add spec' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('listitem', { name: 'Spec Material' })).toContainText('Leather')

    // IN_USE: the category still has a subcategory
    await page.getByRole('button', { name: `Delete ${name}` }).click()
    const confirm = page.getByRole('dialog', { name: `Delete ${name}?` })
    await confirm.getByRole('button', { name: 'Delete' }).click()
    await expect(confirm.getByRole('alert')).toContainText('still has subcategories')
  })

  test('owner brand CRUD with a logo; NAME_TAKEN', async ({ page }) => {
    await signIn(page, owner)
    await page.goto('/brands')
    const name = `E2E Razer ${RUN}`
    await page.getByRole('button', { name: 'New brand' }).click()
    let dialog = page.getByRole('dialog', { name: 'New brand' })
    await dialog.getByLabel('Name').fill(name)
    await dialog.getByTestId('brands-file-input').setInputFiles(pngFile('logo.png'))
    await expect(dialog.getByRole('img', { name: 'Logo preview' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Add brand' }).click()
    await expect(page.getByRole('row', { name: `Edit ${name}` })).toBeVisible()

    await page.getByRole('button', { name: 'New brand' }).click()
    dialog = page.getByRole('dialog', { name: 'New brand' })
    await dialog.getByLabel('Name').fill(name)
    await dialog.getByRole('button', { name: 'Add brand' }).click()
    await expect(dialog.getByLabel('Name')).toHaveAttribute('aria-invalid', 'true')
    await dialog.getByRole('button', { name: 'Cancel' }).click()

    await page.getByRole('row', { name: `Edit ${name}` }).click()
    dialog = page.getByRole('dialog', { name: `Edit ${name}` })
    await dialog.getByLabel('Name').fill(`${name} Inc`)
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('row', { name: `Edit ${name} Inc` })).toBeVisible()

    await page.getByRole('row', { name: `Edit ${name} Inc` }).click()
    await page.getByRole('dialog', { name: `Edit ${name} Inc` }).getByRole('button', { name: 'Delete brand' }).click()
    await page.getByRole('dialog', { name: `Delete ${name} Inc?` }).getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByRole('row', { name: `Edit ${name} Inc` })).toHaveCount(0)
  })

  test('owner creates a product (2 variants, photo, spec), edits a price; SKU_TAKEN on variants.1.sku', async ({ page }) => {
    const api = await ownerApi()
    const seeded = await seedCatalog(api, `P${RUN}`)
    await api.dispose()
    await signIn(page, owner)

    await page.goto('/products/new')
    const basics = page.getByRole('region', { name: 'Basics' })
    const name = `E2E Zephyrus ${RUN}`
    await basics.getByLabel('Name', { exact: true }).fill(name)
    await basics.getByLabel('Short blurb').fill('A real-API product made by the admin e2e suite.')
    await basics.getByLabel('Status').selectOption('ACTIVE')
    await basics.getByLabel('Brand').selectOption({ label: seeded.brand.name })
    await basics.getByLabel('Category', { exact: true }).selectOption({ label: seeded.category.name })
    await basics.getByLabel('Subcategory').selectOption({ label: seeded.sub.name })
    await page.getByRole('region', { name: 'Specs' }).getByLabel('Memory').selectOption('32 GB')
    await page.getByTestId('products-file-input').setInputFiles(pngFile('front.png'))
    await expect(page.getByRole('img', { name: 'Photo 1' })).toBeVisible()
    const v1 = page.getByRole('group', { name: 'Variant 1', exact: true })
    await v1.getByLabel('SKU').fill(`E2E-${RUN}-A`)
    await v1.getByLabel('Variant name').fill('16 GB')
    await v1.getByLabel('Price', { exact: true }).fill('300000')
    await page.getByRole('button', { name: 'Add variant' }).click()
    const v2 = page.getByRole('group', { name: 'Variant 2', exact: true })
    await v2.getByLabel('SKU').fill(`E2E-${RUN}-B`)
    await v2.getByLabel('Variant name').fill('32 GB')
    await v2.getByLabel('Price', { exact: true }).fill('350000')
    await page.getByRole('button', { name: 'Create product' }).click()
    await expect(page).toHaveURL(/\/products\/(?!new)[^/]+$/)
    await expect(page.getByRole('heading', { name })).toBeVisible()

    // edit price
    const price = v1.getByLabel('Price', { exact: true })
    await price.click()
    await price.press('ControlOrMeta+a')
    await price.pressSequentially('290000')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    const id = page.url().split('/').pop()!
    const detail = (await (await page.request.get(`/api/products/${id}`)).json()) as ProductDetail
    expect(detail.variants.map((v) => v.price).sort()).toEqual([290_000_00, 350_000_00])
    expect(detail.images).toHaveLength(1)
    expect(detail.attributes[0]).toMatchObject({ key: 'memory', value: '32 GB' })

    // list
    await page.goto(`/products?q=${encodeURIComponent(name)}`)
    await expect(page.getByRole('row', { name: `Open ${name}` })).toContainText('Rs 290,000')

    // SKU_TAKEN on the second variant of another product
    await page.goto('/products/new')
    await basics.getByLabel('Name', { exact: true }).fill(`E2E Copy ${RUN}`)
    await basics.getByLabel('Short blurb').fill('This one must fail on its second SKU.')
    await basics.getByLabel('Brand').selectOption({ label: seeded.brand.name })
    await basics.getByLabel('Category', { exact: true }).selectOption({ label: seeded.category.name })
    await basics.getByLabel('Subcategory').selectOption({ label: seeded.sub.name })
    await v1.getByLabel('SKU').fill(`E2E-${RUN}-C`)
    await v1.getByLabel('Variant name').fill('Base')
    await v1.getByLabel('Price', { exact: true }).fill('1000')
    await page.getByRole('button', { name: 'Add variant' }).click()
    await v2.getByLabel('SKU').fill(`E2E-${RUN}-B`)
    await v2.getByLabel('Variant name').fill('Taken')
    await v2.getByLabel('Price', { exact: true }).fill('1000')
    await page.getByRole('button', { name: 'Create product' }).click()
    await expect(v2.getByLabel('SKU')).toHaveAttribute('aria-invalid', 'true')
    await expect(v1.getByLabel('SKU')).not.toHaveAttribute('aria-invalid', 'true')
    await expect(page).toHaveURL('/products/new')
  })

  test('STAFF sees products read-only; MANAGER edits without cost fields', async ({ browser }) => {
    const api = await ownerApi()
    const seeded = await seedCatalog(api, `R${RUN}`)
    const created = await api.post('/products', {
      data: {
        name: `E2E Roles ${RUN}`,
        blurb: 'Product used by the role checks.',
        brandId: seeded.brand.id,
        subcategoryId: seeded.sub.id,
        status: 'DRAFT',
        variants: [{ sku: `E2E-${RUN}-R`, name: 'Base', options: {}, price: 100_000_00, costPrice: 80_000_00 }],
      },
    })
    expect(created.status()).toBe(201)
    const product = (await created.json()) as ProductDetail
    await api.dispose()

    const asRole = async (user: typeof staff | typeof manager, check: (page: Page) => Promise<void>) => {
      const context = await browser.newContext({ baseURL: test.info().project.use.baseURL })
      const page = await context.newPage()
      await signIn(page, user)
      await check(page)
      await context.close()
    }

    await asRole(staff, async (page) => {
      await page.goto('/products')
      await expect(page.getByRole('heading', { name: 'Products', level: 1 })).toBeVisible()
      await expect(page.getByRole('link', { name: 'New product' })).toHaveCount(0)
      await page.goto(`/products/${product.id}`)
      await expect(page.getByText('View only. Your role can’t edit the catalog.')).toBeVisible()
      await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0)
      await expect(page.getByText('Cost price')).toHaveCount(0)
    })

    await asRole(manager, async (page) => {
      await page.goto(`/products/${product.id}`)
      const v1 = page.getByRole('group', { name: 'Variant 1', exact: true })
      await expect(v1.getByLabel('Price', { exact: true })).toBeVisible()
      await expect(page.getByLabel('Cost price')).toHaveCount(0)
    })
  })
})
