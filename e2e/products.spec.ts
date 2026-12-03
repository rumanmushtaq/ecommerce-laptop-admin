import { expect, test, type Locator, type Page } from '@playwright/test'
import { fakeCatalog, hasHorizontalScroll, pngFile, type FakeCatalog } from './catalog-helpers'

/**
 * Product list and editor — UI behaviour against the in-memory fake API (e2e/catalog-helpers.ts).
 * Real-API flows live in catalog-api.spec.ts.
 */

const row = (page: Page, name: string) => page.getByRole('row', { name: `Open ${name}`, exact: true })
const variant = (page: Page, n: number) => page.getByRole('group', { name: `Variant ${n}`, exact: true })
const specs = (page: Page) => page.getByRole('region', { name: 'Specs' })
const basics = (page: Page) => page.getByRole('region', { name: 'Basics' })

async function openList(page: Page, query = '') {
  await page.goto(`/products${query}`)
  await expect(page.getByRole('heading', { name: 'Products', level: 1 })).toBeVisible()
}

/**
 * Replaces the text of a money input the way a person does (click, select all, type). Playwright's fill()
 * selects first and the field then reformats on focus ("449,999" → "449999"), which drops that selection.
 */
async function fillMoney(input: Locator, text: string) {
  await input.click()
  await input.press('ControlOrMeta+a')
  await input.pressSequentially(text)
}

async function fillVariant(group: Locator, v: { sku: string; name: string; price: string }) {
  await group.getByLabel('SKU').fill(v.sku)
  await group.getByLabel('Variant name').fill(v.name)
  await group.getByLabel('Price', { exact: true }).fill(v.price)
}

/** Basics for a new ASUS gaming laptop. */
async function fillBasics(page: Page, name = 'ASUS TUF Gaming A15') {
  const b = basics(page)
  await b.getByLabel('Name', { exact: true }).fill(name)
  await b.getByLabel('Short blurb').fill('Tough 15-inch gaming laptop with a 144 Hz screen.')
  await b.getByLabel('Brand').selectOption({ label: 'ASUS' })
  await b.getByLabel('Category', { exact: true }).selectOption({ label: 'Laptops' })
  await b.getByLabel('Subcategory').selectOption({ label: 'Gaming laptops' })
}

const lastBody = (fake: FakeCatalog, method: string, path: string | RegExp) => {
  const calls = fake.callsTo(method, path)
  return calls[calls.length - 1]?.body as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
}

test.describe('product list (UI, fake API)', () => {
  test('shows photo, brand, category › subcategory, status, price, low stock, variants', async ({ page }) => {
    await fakeCatalog(page)
    await openList(page)
    await expect(page.getByText('7 products')).toBeVisible()
    const rog = row(page, 'ASUS ROG Zephyrus G14')
    await expect(rog).toContainText('ASUS')
    await expect(rog).toContainText('Laptops › Gaming laptops')
    await expect(rog).toContainText('Active')
    await expect(rog).toContainText('Rs 449,999')
    await expect(rog).toContainText('9 (low stock)')
    await expect(rog.getByLabel('Featured')).toBeVisible()
    await expect(rog.getByRole('cell').nth(7)).toHaveText('2')
    await expect(row(page, 'MacBook Air 13 M3')).not.toContainText('low stock')
    await expect(row(page, 'Lenovo ThinkPad X1 Carbon')).toContainText('Draft')
    // newest first by default
    await expect(page.getByRole('row').nth(1)).toHaveAccessibleName('Open ASUS ROG Zephyrus G14')
    await expect(page.getByText('Showing 1–7 of 7')).toBeVisible()
    await expect(row(page, 'ASUS Zenbook 14 OLED'), 'archived products are hidden by default').toHaveCount(0)
    await page.getByLabel('Status').selectOption('ARCHIVED')
    await expect(row(page, 'ASUS Zenbook 14 OLED')).toContainText('Archived')
  })

  test('search is debounced into ?q= and survives a reload', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await openList(page)
    await page.getByLabel('Search products').pressSequentially('macbook', { delay: 30 })
    await expect(page).toHaveURL(/\/products\?q=macbook$/)
    await expect(row(page, 'MacBook Air 13 M3')).toBeVisible()
    await expect(row(page, 'ASUS ROG Zephyrus G14')).toHaveCount(0)
    await expect(page.getByText('2 products match')).toBeVisible()
    const searched = fake.callsTo('GET', '/products').map((c) => c.query.get('q')).filter(Boolean)
    expect(searched, 'one request for the whole word, not one per key').toEqual(['macbook'])

    await page.reload()
    await expect(page.getByLabel('Search products')).toHaveValue('macbook')
    await expect(row(page, 'MacBook Pro 14 M4 Pro')).toBeVisible()

    // by SKU
    await page.getByLabel('Search products').fill('NUC14')
    await expect(page).toHaveURL(/q=NUC14/)
    await expect(row(page, 'ASUS NUC 14 Pro')).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(2)

    // nothing found
    await page.getByLabel('Search products').fill('zzz-nothing')
    await expect(page.getByText('No products match')).toBeVisible()
    await page.getByRole('button', { name: 'Clear search' }).click()
    await expect(page).toHaveURL(/\/products$/)
    await expect(page.getByText('Showing 1–7 of 7')).toBeVisible()
  })

  test('filters (status, category › subcategory, brand, low stock) live in the URL', async ({ page }) => {
    await fakeCatalog(page)
    await openList(page)

    await page.getByLabel('Status').selectOption('DRAFT')
    await expect(page).toHaveURL(/status=DRAFT/)
    await expect(row(page, 'Lenovo ThinkPad X1 Carbon')).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(2)
    await page.getByLabel('Status').selectOption('')

    await expect(page.getByLabel('Subcategory')).toBeDisabled()
    await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Desktops' })
    await expect(page).toHaveURL(/categoryId=cat_/)
    await expect(page.getByText('Showing 1–2 of 2')).toBeVisible()
    await page.getByLabel('Subcategory').selectOption({ label: 'Mini PCs' })
    await expect(page).toHaveURL(/categoryId=cat_.*subcategoryId=sub_/)
    await expect(row(page, 'ASUS NUC 14 Pro')).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(2)
    // changing the category drops the subcategory
    await page.getByLabel('Category', { exact: true }).selectOption({ label: 'Laptops' })
    await expect(page).not.toHaveURL(/subcategoryId/)

    await page.getByLabel('Brand').selectOption({ label: 'Apple' })
    await expect(page.getByText('Showing 1–2 of 2')).toBeVisible()
    await page.getByRole('button', { name: 'Low stock' }).click()
    await expect(page.getByRole('button', { name: 'Low stock' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page).toHaveURL(/lowStock=1/)
    await expect(row(page, 'MacBook Pro 14 M4 Pro')).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(2)

    // reload restores everything from the URL
    await page.reload()
    await expect(page.getByLabel('Brand')).toHaveValue(/brand_/)
    await expect(page.getByRole('button', { name: 'Low stock' })).toHaveAttribute('aria-pressed', 'true')
    await expect(row(page, 'MacBook Pro 14 M4 Pro')).toBeVisible()

    await page.getByRole('button', { name: 'Clear filters' }).click()
    await expect(page).toHaveURL(/\/products$/)
    await expect(page.getByText('Showing 1–7 of 7')).toBeVisible()
  })

  test('sort is kept in the URL and applied by the server', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await openList(page)
    await page.getByLabel('Sort').selectOption('priceFrom:desc')
    await expect(page).toHaveURL(/sort=priceFrom%3Adesc|sort=priceFrom:desc/)
    await expect(page.getByRole('row').nth(1)).toHaveAccessibleName('Open MacBook Pro 14 M4 Pro')
    expect(fake.callsTo('GET', '/products').at(-1)!.query.get('sort')).toBe('priceFrom:desc')
    await page.getByLabel('Sort').selectOption('name:asc')
    await expect(page.getByRole('row').nth(1)).toHaveAccessibleName('Open ASUS NUC 14 Pro')
    await page.reload()
    await expect(page.getByLabel('Sort')).toHaveValue('name:asc')
    // the default sort is not written into the URL
    await page.getByLabel('Sort').selectOption('updatedAt:desc')
    await expect(page).toHaveURL(/\/products$/)
  })

  test('pages through the server 20 rows at a time, page kept in the URL', async ({ page }) => {
    const { fake, ids } = await fakeCatalog(page)
    for (let i = 1; i <= 55; i += 1) {
      fake.addProduct({
        name: `Bulk Monitor ${String(i).padStart(2, '0')}`,
        brand: ids.lenovo,
        category: ids.desktops,
        variants: [{ sku: `BULK-${i}`, name: 'Std', price: 50_000_00 + i }],
        updatedAt: new Date(Date.UTC(2020, 0, i)).toISOString(),
      })
    }
    await openList(page)
    await expect(page.getByText('Showing 1–20 of 62')).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(21)
    await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled()

    await page.getByRole('button', { name: 'Next page' }).click()
    await expect(page).toHaveURL(/\/products\?page=2$/)
    await expect(page.getByText('Showing 21–40 of 62')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page')

    await page.getByRole('button', { name: 'Page 4' }).click()
    await expect(page.getByText('Showing 61–62 of 62')).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(3)
    await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled()

    // a reload stays on the page; a new filter starts again at page 1
    await page.reload()
    await expect(page.getByText('Showing 61–62 of 62')).toBeVisible()
    await page.getByLabel('Brand').selectOption({ label: 'Apple' })
    await expect(page).not.toHaveURL(/page=/)
    await expect(page.getByText('Showing 1–2 of 2')).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Pages' })).toHaveCount(0)

    const pages = fake.callsTo('GET', '/products').map((c) => [c.query.get('page'), c.query.get('pageSize')])
    expect(pages.slice(0, 4)).toEqual([['1', '20'], ['2', '20'], ['4', '20'], ['4', '20']])
  })

  test('row click opens the editor; "New product" opens an empty one', async ({ page }) => {
    await fakeCatalog(page)
    await openList(page)
    await row(page, 'MacBook Air 13 M3').click()
    await expect(page).toHaveURL(/\/products\/prod_/)
    await expect(page.getByRole('heading', { name: 'MacBook Air 13 M3' })).toBeVisible()
    await page.getByRole('link', { name: 'Products', exact: true }).first().click()
    await page.getByRole('link', { name: 'New product' }).click()
    await expect(page).toHaveURL('/products/new')
    await expect(page.getByRole('heading', { name: 'New product' })).toBeVisible()
    await expect(variant(page, 1)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Remove variant 1' })).toBeDisabled()
  })
})

test.describe('product editor (UI, fake API)', () => {
  test('creates a product with 2 variants, a photo and specs; it appears in the list', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await page.goto('/products/new')
    await fillBasics(page)
    await expect(basics(page).getByTestId('slug-preview')).toHaveText('noctis.pk/products/asus-tuf-gaming-a15 (from the name)')
    await basics(page).getByLabel('Status').selectOption('ACTIVE')

    // specs generated from the Laptops attributes
    const s = specs(page)
    await expect(s.getByLabel('Memory')).toBeVisible()
    await s.getByLabel('Memory').selectOption('32 GB')
    await s.getByLabel('Screen size (inch)').fill('15.6')
    await s.getByRole('switch', { name: 'Touchscreen' }).click()

    // photo
    await page.getByTestId('products-file-input').setInputFiles(pngFile('tuf-front.png'))
    await expect(page.getByRole('img', { name: 'Photo 1' })).toBeVisible()
    await page.getByLabel('Alt text, photo 1').fill('TUF A15 from the front')

    // variants
    await fillVariant(variant(page, 1), { sku: 'tuf-a15-16', name: '16 GB · 512 GB', price: '229999' })
    await variant(page, 1).getByLabel('Compare-at price').fill('249999')
    await page.getByRole('button', { name: 'Add variant' }).click()
    await fillVariant(variant(page, 2), { sku: 'TUF-A15-32', name: '32 GB · 1 TB', price: '279999' })
    await variant(page, 2).getByLabel('Color').fill('Mecha Grey')
    await page.getByLabel('Variant, photo 1').selectOption('TUF-A15-16')

    await page.getByRole('button', { name: 'Create product' }).click()
    await expect(page).toHaveURL(/\/products\/prod_/)
    await expect(page.getByRole('heading', { name: 'ASUS TUF Gaming A15' })).toBeVisible()
    await expect(page.getByText('No changes')).toBeVisible()

    const body = lastBody(fake, 'POST', '/products')
    expect(body).toMatchObject({ name: 'ASUS TUF Gaming A15', status: 'ACTIVE', featured: false })
    expect(body.categoryId, 'UI-only field is not sent').toBeUndefined()
    expect(body.variants).toHaveLength(2)
    expect(body.variants[0]).toMatchObject({ sku: 'TUF-A15-16', price: 229_999_00, compareAtPrice: 249_999_00, lowStockAt: 3, active: true })
    expect(body.variants[1]).toMatchObject({ sku: 'TUF-A15-32', price: 279_999_00, options: { color: 'Mecha Grey' } })
    expect(body.attributes.map((a: { value: string }) => a.value)).toEqual(['32 GB', '15.6', 'true'])
    expect(body.images).toHaveLength(1)
    expect(body.images[0]).toMatchObject({ alt: 'TUF A15 from the front', variantSku: 'TUF-A15-16' })
    expect(body.images[0].url).toMatch(/^\/api\/uploads\/products\//)

    // stock is read-only and starts at 0
    await expect(variant(page, 1).getByLabel('Stock 0')).toBeVisible()
    await expect(variant(page, 1).getByRole('link', { name: 'Inventory' })).toHaveAttribute('href', '/inventory?q=TUF-A15-16')

    await page.getByRole('link', { name: 'Products', exact: true }).first().click()
    const created = row(page, 'ASUS TUF Gaming A15')
    await expect(created).toContainText('Rs 229,999')
    await expect(created).toContainText('Active')
  })

  test('edits a price; the list shows the new "price from" without a blank table', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await openList(page)
    await row(page, 'ASUS ROG Zephyrus G14').click()
    await expect(page.getByRole('heading', { name: 'ASUS ROG Zephyrus G14' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    const price = variant(page, 1).getByLabel('Price', { exact: true })
    await expect(price).toHaveValue('449,999')
    await fillMoney(price, '419999.50')
    await expect(page.getByText('Unsaved changes')).toBeVisible()
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    await expect(price).toHaveValue('419,999.5')
    const body = lastBody(fake, 'PATCH', /^\/products\//)
    expect(body.variants[0]).toMatchObject({ id: expect.stringMatching(/^var_/), price: 41_999_950 })
    expect(body.variants[1].price).toBe(529_999_00)

    await page.getByRole('link', { name: 'Products', exact: true }).first().click()
    await expect(row(page, 'ASUS ROG Zephyrus G14')).toContainText('Rs 419,999.50')
  })

  test('SKU_TAKEN lands on variants.1.sku', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await page.goto('/products/new')
    await fillBasics(page, 'Duplicate SKU Laptop')
    await fillVariant(variant(page, 1), { sku: 'NEW-SKU-1', name: 'Base', price: '100000' })
    await page.getByRole('button', { name: 'Add variant' }).click()
    await fillVariant(variant(page, 2), { sku: 'mba13-m3-8', name: 'Copy', price: '120000' })
    await page.getByRole('button', { name: 'Create product' }).click()
    const sku = variant(page, 2).getByLabel('SKU')
    await expect(variant(page, 2).getByText('SKU MBA13-M3-8 is already used by another product.')).toBeVisible()
    await expect(sku).toHaveAttribute('aria-invalid', 'true')
    await expect(sku).toBeFocused()
    await expect(variant(page, 1).getByLabel('SKU')).not.toHaveAttribute('aria-invalid', 'true')
    await expect(page).toHaveURL('/products/new')
    expect(fake.products.map((p) => p.name)).not.toContain('Duplicate SKU Laptop')
  })

  test('client validation: duplicate SKUs, required fields and compare-at price', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await page.goto('/products/new')
    await page.getByRole('button', { name: 'Create product' }).click()
    await expect(basics(page).getByText('At least 2 characters')).toBeVisible()
    await expect(basics(page).getByRole('alert').filter({ hasText: 'Choose a brand' })).toBeVisible()
    await expect(basics(page).getByRole('alert').filter({ hasText: 'Choose a subcategory' })).toBeVisible()
    await expect(variant(page, 1).getByText('Required').first()).toBeVisible()

    await fillBasics(page, 'Validation Laptop')
    await fillVariant(variant(page, 1), { sku: 'VAL-1', name: 'A', price: '1000' })
    await variant(page, 1).getByLabel('Compare-at price').fill('900')
    await page.getByRole('button', { name: 'Add variant' }).click()
    await fillVariant(variant(page, 2), { sku: 'val-1', name: 'B', price: '1000' })
    await page.getByRole('button', { name: 'Create product' }).click()
    await expect(variant(page, 1).getByText('Compare-at price must be higher than the price')).toBeVisible()
    await expect(page.getByText('Each variant needs its own SKU')).toBeVisible()
    expect(fake.callsTo('POST', '/products')).toHaveLength(0)
  })

  test('publishing without a photo is blocked on the Photos section', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await page.goto('/products/new')
    await fillBasics(page, 'No Photo Laptop')
    await fillVariant(variant(page, 1), { sku: 'NOPHOTO-1', name: 'Base', price: '99999' })
    await basics(page).getByLabel('Status').selectOption('ACTIVE')
    await page.getByRole('button', { name: 'Create product' }).click()
    await expect(page.getByRole('region', { name: 'Photos' }).getByRole('alert')).toHaveText('Add a photo before publishing')
    await expect(page.getByRole('navigation', { name: 'Editor sections' }).getByRole('link', { name: /Photos/ })).toContainText('Photos')
    expect(fake.callsTo('POST', '/products')).toHaveLength(0)

    // a draft can be saved without photos
    await basics(page).getByLabel('Status').selectOption('DRAFT')
    await page.getByRole('button', { name: 'Create product' }).click()
    await expect(page).toHaveURL(/\/products\/prod_/)
  })

  test('server spec errors map back to the right row (only filled specs are sent)', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await page.goto('/products/new')
    await fillBasics(page, 'Spec Error Laptop')
    await fillVariant(variant(page, 1), { sku: 'SPEC-ERR-1', name: 'Base', price: '99999' })
    // Memory (row 0) left empty, Screen size (row 1) filled: it is attributes.0 in the body
    await specs(page).getByLabel('Screen size (inch)').fill('999')
    fake.failOnce('POST', /^\/products$/, 400, 'INVALID_ATTRIBUTE', 'Invalid spec value', { 'attributes.0.value': 'Screen size must be 10–20 inch' })
    await page.getByRole('button', { name: 'Create product' }).click()
    await expect(specs(page).getByText('Screen size must be 10–20 inch')).toBeVisible()
    await expect(specs(page).getByLabel('Screen size (inch)')).toHaveAttribute('aria-invalid', 'true')
    await expect(specs(page).getByLabel('Memory')).not.toHaveAttribute('aria-invalid', 'true')
    expect(lastBody(fake, 'POST', '/products').attributes).toHaveLength(1)
  })

  test('SLUG_TAKEN and VARIANT_IN_USE are shown where they belong', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await openList(page)
    await row(page, 'MacBook Air 13 M3').click()
    await basics(page).getByLabel('Slug (optional)').fill('asus-rog-zephyrus-g14')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(basics(page).getByText('This slug is already used by another product.')).toBeVisible()

    await basics(page).getByLabel('Slug (optional)').fill('macbook-air-13-m3-2024')
    const message = 'MBA13-M3-8 has orders. Deactivate it instead of removing it.'
    fake.failOnce('PATCH', /^\/products\//, 409, 'VARIANT_IN_USE', message, { variants: message })
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('region', { name: 'Variants' }).getByRole('alert')).toHaveText(message)
  })

  test('changing category asks before clearing specs', async ({ page }) => {
    await fakeCatalog(page)
    await page.goto('/products/new')
    await fillBasics(page, 'Category Switch')
    await specs(page).getByLabel('Memory').selectOption('16 GB')

    await basics(page).getByLabel('Category', { exact: true }).selectOption({ label: 'Desktops' })
    const dialog = page.getByRole('dialog', { name: 'Change category?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Keep category' }).click()
    await expect(dialog).toBeHidden()
    await expect(basics(page).getByLabel('Category', { exact: true })).toHaveValue(/cat_/)
    await expect(basics(page).getByLabel('Category', { exact: true }).locator('option:checked')).toHaveText('Laptops')
    await expect(specs(page).getByLabel('Memory')).toHaveValue('16 GB')
    await expect(basics(page).getByLabel('Subcategory').locator('option:checked')).toHaveText('Gaming laptops')

    await basics(page).getByLabel('Category', { exact: true }).selectOption({ label: 'Desktops' })
    await page.getByRole('dialog', { name: 'Change category?' }).getByRole('button', { name: 'Change and clear specs' }).click()
    await expect(specs(page)).toContainText('Desktops has no specs yet.')
    await expect(basics(page).getByLabel('Subcategory').locator('option:checked')).toHaveText('Choose a subcategory')

    // with no spec values filled, switching back does not ask
    await basics(page).getByLabel('Category', { exact: true }).selectOption({ label: 'Laptops' })
    await expect(page.getByRole('dialog', { name: 'Change category?' })).toHaveCount(0)
    await expect(specs(page).getByLabel('Memory')).toHaveValue('')
  })

  test('photos: add several, reorder with up/down, replace and remove', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await openList(page)
    await row(page, 'MacBook Air 13 M3').click()
    const photos = page.getByRole('region', { name: 'Photos' })
    await expect(photos.getByRole('img', { name: 'Photo 1' })).toHaveAttribute('src', /seed-/)
    await page.getByTestId('products-file-input').setInputFiles([pngFile('side.png'), pngFile('back.png')])
    await expect(photos.getByRole('img', { name: 'Photo 3' })).toHaveAttribute('src', /back\.png$/)
    await photos.getByRole('button', { name: 'Move photo 3 up' }).click()
    await expect(photos.getByRole('img', { name: 'Photo 2' })).toHaveAttribute('src', /back\.png$/)
    await expect(photos.getByRole('button', { name: 'Move photo 1 up' })).toBeDisabled()
    await photos.getByRole('button', { name: 'Move photo 2 up' }).click()
    await expect(photos.getByRole('img', { name: 'Photo 1' })).toHaveAttribute('src', /back\.png$/)
    await expect(photos.getByText('Cover', { exact: true })).toBeVisible()

    const chooser = page.waitForEvent('filechooser')
    await photos.getByRole('button', { name: 'Replace photo 3' }).click()
    await (await chooser).setFiles(pngFile('side-v2.png'))
    await expect(photos.getByRole('img', { name: 'Photo 3' })).toHaveAttribute('src', /side-v2\.png$/)
    await photos.getByRole('button', { name: 'Remove photo 2' }).click()
    await expect(photos.getByRole('img')).toHaveCount(2)

    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    expect(lastBody(fake, 'PATCH', /^\/products\//).images.map((i: { url: string }) => i.url.replace(/^.*\//, '').replace(/^[a-z0-9]+-/, ''))).toEqual([
      'back.png',
      'side-v2.png',
    ])
  })

  test('unsaved changes: in-app links ask first, Discard resets, and the browser asks on unload', async ({ page }) => {
    await fakeCatalog(page)
    await openList(page)
    await row(page, 'MacBook Air 13 M3').click()
    const name = basics(page).getByLabel('Name', { exact: true })
    await name.fill('MacBook Air 13 M3 (2025)')

    await page.getByRole('navigation').getByRole('link', { name: 'Brands' }).click()
    const dialog = page.getByRole('dialog', { name: 'Discard unsaved changes?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Keep editing' }).click()
    await expect(page).toHaveURL(/\/products\/prod_/)
    await expect(name).toHaveValue('MacBook Air 13 M3 (2025)')

    await page.getByRole('link', { name: 'Products', exact: true }).first().click()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/products\/prod_/)

    // the browser's own prompt on close / reload
    let unloadPrompt = ''
    page.once('dialog', async (d) => {
      unloadPrompt = d.type()
      await d.dismiss()
    })
    await page.close({ runBeforeUnload: true })
    await expect.poll(() => unloadPrompt).toBe('beforeunload')
  })

  test('unsaved changes: Discard resets the form, then links work without asking', async ({ page }) => {
    await fakeCatalog(page)
    await openList(page)
    await row(page, 'MacBook Air 13 M3').click()
    const name = basics(page).getByLabel('Name', { exact: true })
    await name.fill('Changed')
    await page.getByRole('button', { name: /Discard/ }).click()
    await expect(name).toHaveValue('MacBook Air 13 M3')
    await expect(page.getByText('No changes')).toBeVisible()
    await page.getByRole('navigation').getByRole('link', { name: 'Brands' }).click()
    await expect(page).toHaveURL('/brands')

    // leave with changes after confirming
    await page.goBack()
    await basics(page).getByLabel('Name', { exact: true }).fill('Changed again')
    await page.getByRole('navigation').getByRole('link', { name: 'Categories' }).click()
    await page.getByRole('dialog', { name: 'Discard unsaved changes?' }).getByRole('button', { name: 'Discard and leave' }).click()
    await expect(page).toHaveURL('/categories')
  })

  test('archive asks, then marks the product Archived', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await openList(page)
    await row(page, 'Lenovo Legion Pro 7i').click()
    await expect(page.getByText('No changes')).toBeVisible()
    await page.getByRole('button', { name: 'Archive' }).click()
    await page.getByRole('dialog', { name: 'Archive Lenovo Legion Pro 7i?' }).getByRole('button', { name: 'Archive' }).click()
    await expect(page.locator('h1 + span')).toHaveText('Archived')
    await expect(page.getByRole('button', { name: 'Archive' })).toHaveCount(0)
    await expect(basics(page).getByLabel('Status')).toHaveValue('ARCHIVED')
    await expect(page.getByText('No changes')).toBeVisible()
    expect(fake.callsTo('DELETE', /^\/products\//)).toHaveLength(1)
  })

  test('unknown product id shows "Product not found"', async ({ page }) => {
    await fakeCatalog(page)
    await page.goto('/products/prod_missing')
    await expect(page.getByRole('heading', { name: 'Product not found' })).toBeVisible()
  })
})

test.describe('roles', () => {
  test('STAFF: no "New product", read-only product page, /products/new is forbidden', async ({ page }) => {
    const { fake } = await fakeCatalog(page, 'STAFF')
    await openList(page)
    await expect(row(page, 'ASUS ROG Zephyrus G14')).toBeVisible()
    await expect(page.getByRole('link', { name: 'New product' })).toHaveCount(0)
    await row(page, 'ASUS ROG Zephyrus G14').click()
    await expect(page.getByText('View only. Your role can’t edit the catalog.')).toBeVisible()
    await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0)
    await expect(page.getByRole('main').getByRole('combobox')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Save|Archive|Create/ })).toHaveCount(0)
    await expect(page.getByRole('listitem', { name: 'Variant ROG-G14-16' })).toContainText('Rs 449,999')
    await expect(page.getByText('Cost price')).toHaveCount(0)
    await expect(page.getByText('16 GB', { exact: true })).toBeVisible()

    await page.goto('/products/new')
    await expect(page.getByRole('heading', { name: /You don.t have access here/ })).toBeVisible()
    expect(fake.calls.filter((c) => c.method !== 'GET')).toHaveLength(0)
  })

  test('MANAGER edits without cost fields; the saved cost is kept', async ({ page }) => {
    const { fake } = await fakeCatalog(page, 'MANAGER')
    await openList(page)
    await row(page, 'ASUS ROG Zephyrus G14').click()
    await expect(variant(page, 1).getByLabel('Price', { exact: true })).toBeVisible()
    await expect(page.getByLabel('Cost price')).toHaveCount(0)
    await expect(page.getByText(/cost/i)).toHaveCount(0)
    await variant(page, 1).getByLabel('Low-stock alert at').fill('4')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    expect(lastBody(fake, 'PATCH', /^\/products\//).variants[0].costPrice).toBeUndefined()
    expect(fake.products[0]!.costs[fake.products[0]!.variants[0]!.id], 'manager save keeps the cost').toBe(380_000_00)
  })

  test('OWNER sees and sends cost price', async ({ page }) => {
    const { fake } = await fakeCatalog(page, 'OWNER')
    await page.goto(`/products/${fake.products[0]!.id}`)
    const cost = variant(page, 1).getByLabel('Cost price')
    await expect(cost).toHaveValue('380,000')
    await fillMoney(cost, '390000')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    expect(lastBody(fake, 'PATCH', /^\/products\//).variants[0].costPrice).toBe(390_000_00)
  })

  test('ACCOUNTANT: read-only product page that shows cost price', async ({ page }) => {
    await fakeCatalog(page, 'ACCOUNTANT')
    await openList(page)
    await expect(page.getByRole('link', { name: 'New product' })).toHaveCount(0)
    await row(page, 'ASUS ROG Zephyrus G14').click()
    await expect(page.getByText('View only. Your role can’t edit the catalog.')).toBeVisible()
    await expect(page.getByRole('listitem', { name: 'Variant ROG-G14-16' })).toContainText('Rs 380,000')
  })
})

test.describe('small screens', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('390 px: list and editor have no horizontal page scroll; save bar stays reachable', async ({ page }) => {
    await fakeCatalog(page)
    await openList(page)
    await expect(row(page, 'ASUS ROG Zephyrus G14')).toBeAttached()
    expect(await hasHorizontalScroll(page)).toBe(false)

    await page.goto('/products/new')
    await expect(variant(page, 1)).toBeVisible()
    expect(await hasHorizontalScroll(page)).toBe(false)
    await basics(page).getByLabel('Name', { exact: true }).fill('Phone width')
    await expect(page.getByRole('button', { name: 'Create product' })).toBeInViewport()

    await openList(page)
    await row(page, 'ASUS ROG Zephyrus G14').click()
    await expect(variant(page, 2)).toBeAttached()
    expect(await hasHorizontalScroll(page)).toBe(false)
  })
})
