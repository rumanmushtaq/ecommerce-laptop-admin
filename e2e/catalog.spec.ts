import { expect, test, type Page } from '@playwright/test'
import { fakeCatalog, hasHorizontalScroll, PNG_1PX, pngFile } from './catalog-helpers'

/**
 * Categories, specs (attributes), brands and the image upload — UI behaviour against the in-memory fake
 * API (e2e/catalog-helpers.ts), so these run whether or not the backend's catalog routes exist yet.
 * Real-API flows live in catalog-api.spec.ts.
 */

const category = (page: Page, name: string) => page.getByRole('list', { name: 'Categories' }).getByRole('listitem', { name, exact: true })

async function openCategories(page: Page) {
  await page.goto('/categories')
  await expect(page.getByRole('heading', { name: 'Categories', level: 1 })).toBeVisible()
  await expect(category(page, 'Laptops')).toBeVisible()
}

test.describe('categories (UI, fake API)', () => {
  test('creates a category with an image (local upload mode) and it appears in the tree without a refetch', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await openCategories(page)
    const listFetches = fake.callsTo('GET', '/catalog/categories').length

    await page.getByRole('button', { name: 'New category' }).click()
    const dialog = page.getByRole('dialog', { name: 'New category' })
    await dialog.getByLabel('Name').fill('Gaming Chairs')
    await dialog.getByLabel('Description').fill('Chairs for long sessions.')
    await dialog.getByTestId('categories-file-input').setInputFiles(pngFile('chair.png'))
    await expect(dialog.getByRole('img', { name: 'Image preview' })).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Replace' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Create category' }).click()
    await expect(dialog).toBeHidden()

    const created = category(page, 'Gaming Chairs')
    await expect(created).toBeVisible()
    await expect(created).toContainText('/gaming-chairs')
    await expect(created).toContainText('0 products')
    await expect(created.locator('img').first()).toHaveAttribute('src', /^\/api\/uploads\/categories\//)

    expect(fake.callsTo('POST', '/uploads/sign')).toHaveLength(1)
    const upload = fake.callsTo('POST', '/uploads/local')
    expect(upload).toHaveLength(1)
    expect(upload[0]!.body).toMatchObject({ folder: 'categories', filename: 'chair.png' })
    const post = fake.callsTo('POST', '/catalog/categories')[0]!.body as Record<string, unknown>
    expect(post).toMatchObject({ name: 'Gaming Chairs', active: true, sortOrder: 0 })
    expect(post.slug).toBeUndefined()
    expect((post.image as { url: string }).url).toMatch(/^\/api\/uploads\/categories\/.+chair\.png$/)
    expect(fake.callsTo('GET', '/catalog/categories'), 'tree updated from the POST answer').toHaveLength(listFetches)
  })

  test('shows the derived slug live, and a typed slug replaces it', async ({ page }) => {
    await fakeCatalog(page)
    await openCategories(page)
    await page.getByRole('button', { name: 'New category' }).click()
    const dialog = page.getByRole('dialog', { name: 'New category' })
    const preview = dialog.getByTestId('slug-preview')
    await expect(preview).toHaveText('Type a name to see the link')
    await dialog.getByLabel('Name').fill('Creative Pro 14″ Café')
    await expect(preview).toHaveText('noctis.pk/creative-pro-14-cafe (from the name)')
    await dialog.getByLabel('Slug (optional)').fill('studio')
    await expect(preview).toHaveText('noctis.pk/studio')
    await dialog.getByLabel('Slug (optional)').fill('Bad Slug!')
    await dialog.getByRole('button', { name: 'Create category' }).click()
    await expect(dialog.getByText('Use lower-case letters, numbers and single dashes')).toBeVisible()
  })

  test('SLUG_TAKEN from the API lands on the slug field and the dialog stays open', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await openCategories(page)
    await page.getByRole('button', { name: 'New category' }).click()
    const dialog = page.getByRole('dialog', { name: 'New category' })
    await dialog.getByLabel('Name').fill('Notebooks')
    await dialog.getByLabel('Slug (optional)').fill('laptops')
    await dialog.getByRole('button', { name: 'Create category' }).click()
    const slug = dialog.getByLabel('Slug (optional)')
    await expect(slug).toHaveAttribute('aria-invalid', 'true')
    await expect(dialog.getByText('This slug is already used by another category.')).toBeVisible()
    await expect(slug).toBeFocused()
    expect(fake.categories.map((c) => c.name)).not.toContain('Notebooks')
  })

  test('edits a category: new name and hidden, written into the tree', async ({ page }) => {
    await fakeCatalog(page)
    await openCategories(page)
    await page.getByRole('button', { name: 'Edit Displays' }).click()
    const dialog = page.getByRole('dialog', { name: 'Edit Displays' })
    await expect(dialog.getByLabel('Slug (optional)')).toHaveValue('displays')
    await dialog.getByLabel('Name').fill('Monitors & Displays')
    await dialog.getByRole('switch', { name: 'Active' }).click()
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog).toBeHidden()
    const row = category(page, 'Monitors & Displays')
    await expect(row).toContainText('Hidden')
  })

  test('delete: IN_USE explains why (category with subcategories, subcategory with products); an empty one goes', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await openCategories(page)

    await page.getByRole('button', { name: 'Delete Laptops' }).click()
    let confirm = page.getByRole('dialog', { name: 'Delete Laptops?' })
    await confirm.getByRole('button', { name: 'Delete' }).click()
    await expect(confirm.getByRole('alert')).toHaveText('Laptops still has subcategories. Delete them first.')
    await confirm.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(category(page, 'Laptops')).toBeVisible()

    await page.getByRole('button', { name: 'Delete Gaming laptops' }).click()
    confirm = page.getByRole('dialog', { name: 'Delete Gaming laptops?' })
    await confirm.getByRole('button', { name: 'Delete' }).click()
    await expect(confirm.getByRole('alert')).toContainText('Gaming laptops still has products')
    await page.keyboard.press('Escape')
    await expect(confirm).toBeHidden()

    await page.getByRole('button', { name: 'Delete Monitors' }).click()
    confirm = page.getByRole('dialog', { name: 'Delete Monitors?' })
    await confirm.getByRole('button', { name: 'Delete' }).click()
    await expect(confirm).toBeHidden()
    await expect(category(page, 'Displays').getByRole('listitem', { name: 'Monitors' })).toHaveCount(0)
    expect(fake.callsTo('DELETE', /^\/catalog\/subcategories\//)).toHaveLength(2)
  })

  test('adds a subcategory with a derived slug under its parent', async ({ page }) => {
    await fakeCatalog(page)
    await openCategories(page)
    await page.getByRole('button', { name: 'Add subcategory to Displays' }).click()
    const dialog = page.getByRole('dialog', { name: 'New subcategory' })
    await expect(dialog).toContainText('Inside Displays.')
    await dialog.getByLabel('Name').fill('Portable Monitors')
    await expect(dialog.getByTestId('slug-preview')).toHaveText('noctis.pk/displays/portable-monitors (from the name)')
    await dialog.getByRole('button', { name: 'Add subcategory' }).click()
    await expect(dialog).toBeHidden()
    await expect(category(page, 'Displays').getByRole('listitem', { name: 'Portable Monitors' })).toContainText('/displays/portable-monitors')
  })
})

test.describe('category specs (attributes)', () => {
  test('adds a SELECT spec with an editable option list; key is suggested from the name', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await openCategories(page)
    await category(page, 'Laptops').getByRole('button', { name: 'Specs' }).click()
    const panel = page.getByRole('region', { name: 'Laptops specs' })
    await expect(panel.getByRole('listitem', { name: 'Spec Memory' })).toContainText('16 GB')

    await panel.getByRole('button', { name: 'Add spec' }).click()
    const dialog = page.getByRole('dialog', { name: 'New spec' })
    await dialog.getByLabel('Name').fill('Graphics Memory')
    await expect(dialog.getByLabel('Key')).toHaveValue('graphics_memory')
    await dialog.getByLabel('Type').selectOption('SELECT')
    await dialog.getByRole('button', { name: 'Add spec' }).click()
    await expect(dialog.getByText('Add at least one option')).toBeVisible()

    const input = dialog.getByLabel('Options', { exact: true })
    for (const option of ['4 GB', '8 GB', '12 GB', '8 gb']) {
      await input.fill(option)
      await input.press('Enter')
    }
    const chips = dialog.getByRole('list', { name: 'Option list' })
    await expect(chips.getByRole('listitem')).toHaveText(['4 GB', '8 GB', '12 GB'])
    await dialog.getByRole('button', { name: 'Remove option 4 GB' }).click()
    await input.fill('16 GB')
    await dialog.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(chips.getByRole('listitem')).toHaveText(['8 GB', '12 GB', '16 GB'])
    await dialog.getByLabel('Unit (optional)').fill('VRAM')
    await dialog.getByRole('button', { name: 'Add spec' }).click()
    await expect(dialog).toBeHidden()

    const row = panel.getByRole('listitem', { name: 'Spec Graphics Memory' })
    await expect(row).toContainText('graphics_memory')
    await expect(row).toContainText('Choice list')
    await expect(row).toContainText('12 GB')
    expect(fake.callsTo('POST', '/catalog/attributes')[0]!.body).toMatchObject({
      categoryId: fake.categories[0]!.id,
      key: 'graphics_memory',
      type: 'SELECT',
      options: ['8 GB', '12 GB', '16 GB'],
      unit: 'VRAM',
      filterable: true,
    })
  })

  test('editing keeps key and type fixed; removing a used option shows OPTION_IN_USE on the options field', async ({ page }) => {
    await fakeCatalog(page)
    await openCategories(page)
    await category(page, 'Laptops').getByRole('button', { name: 'Specs' }).click()
    await page.getByRole('button', { name: 'Edit spec Memory' }).click()
    const dialog = page.getByRole('dialog', { name: 'Edit Memory' })
    await expect(dialog).toContainText('Used by 1 product.')
    await expect(dialog.getByLabel('Key')).toHaveCount(0)
    await expect(dialog.getByLabel('Type')).toHaveCount(0)
    await expect(dialog.getByText('memory', { exact: true })).toBeVisible()

    await dialog.getByRole('button', { name: 'Remove option 16 GB' }).click()
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog.getByRole('alert')).toContainText('“16 GB” is used by a product. Change those products first.')
    await expect(dialog.getByLabel('Options', { exact: true })).toHaveAttribute('aria-invalid', 'true')

    // removing an unused option is fine
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Edit spec Memory' }).click()
    const again = page.getByRole('dialog', { name: 'Edit Memory' })
    await again.getByRole('button', { name: 'Remove option 64 GB' }).click()
    await again.getByRole('button', { name: 'Save changes' }).click()
    await expect(again).toBeHidden()
    await expect(page.getByRole('listitem', { name: 'Spec Memory' })).not.toContainText('64 GB')
  })

  test('KEY_TAKEN lands on the key field; deleting a spec asks first', async ({ page }) => {
    await fakeCatalog(page)
    await openCategories(page)
    await category(page, 'Laptops').getByRole('button', { name: 'Specs' }).click()
    const panel = page.getByRole('region', { name: 'Laptops specs' })
    await panel.getByRole('button', { name: 'Add spec' }).click()
    const dialog = page.getByRole('dialog', { name: 'New spec' })
    await dialog.getByLabel('Name').fill('CPU')
    await dialog.getByLabel('Key').fill('cpu')
    await dialog.getByRole('button', { name: 'Add spec' }).click()
    await expect(dialog.getByText('This key is already used in this category.')).toBeVisible()
    await dialog.getByRole('button', { name: 'Cancel' }).click()

    await panel.getByRole('button', { name: 'Delete spec Screen size' }).click()
    const confirm = page.getByRole('dialog', { name: 'Delete spec Screen size?' })
    await expect(confirm).toContainText('1 product loses its “Screen size” value')
    await confirm.getByRole('button', { name: 'Delete' }).click()
    await expect(panel.getByRole('listitem', { name: 'Spec Screen size' })).toHaveCount(0)
  })
})

test.describe('brands (UI, fake API)', () => {
  test('brand CRUD: add with logo, rename, delete; IN_USE and NAME_TAKEN explained', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await page.goto('/brands')
    await expect(page.getByRole('row', { name: 'Edit ASUS' })).toContainText('asus')

    // create
    await page.getByRole('button', { name: 'New brand' }).click()
    let dialog = page.getByRole('dialog', { name: 'New brand' })
    await dialog.getByLabel('Name').fill('Razer')
    await dialog.getByTestId('brands-file-input').setInputFiles(pngFile('razer.png'))
    await expect(dialog.getByRole('img', { name: 'Logo preview' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Add brand' }).click()
    await expect(dialog).toBeHidden()
    const row = page.getByRole('row', { name: 'Edit Razer' })
    await expect(row).toContainText('razer')
    await expect(row.getByRole('img', { name: 'Razer logo' })).toBeVisible()
    expect(fake.callsTo('POST', '/uploads/local')[0]!.body).toMatchObject({ folder: 'brands' })

    // NAME_TAKEN
    await page.getByRole('button', { name: 'New brand' }).click()
    dialog = page.getByRole('dialog', { name: 'New brand' })
    await dialog.getByLabel('Name').fill('apple')
    await dialog.getByRole('button', { name: 'Add brand' }).click()
    await expect(dialog.getByText('A brand with this name exists.')).toBeVisible()
    await dialog.getByRole('button', { name: 'Cancel' }).click()

    // rename
    await row.click()
    dialog = page.getByRole('dialog', { name: 'Edit Razer' })
    await dialog.getByLabel('Name').fill('Razer Inc')
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('row', { name: 'Edit Razer Inc' })).toBeVisible()

    // delete (unused)
    await page.getByRole('row', { name: 'Edit Razer Inc' }).click()
    await page.getByRole('dialog', { name: 'Edit Razer Inc' }).getByRole('button', { name: 'Delete brand' }).click()
    await page.getByRole('dialog', { name: 'Delete Razer Inc?' }).getByRole('button', { name: 'Delete' }).click()
    await expect(page.getByRole('row', { name: 'Edit Razer Inc' })).toHaveCount(0)

    // delete (in use)
    await page.getByRole('row', { name: 'Edit ASUS' }).click()
    await page.getByRole('dialog', { name: 'Edit ASUS' }).getByRole('button', { name: 'Delete brand' }).click()
    const confirm = page.getByRole('dialog', { name: 'Delete ASUS?' })
    await confirm.getByRole('button', { name: 'Delete' }).click()
    await expect(confirm.getByRole('alert')).toHaveText('ASUS still has products. Move them to another brand first.')
    expect(fake.brands.map((b) => b.name)).toContain('ASUS')
  })

  test('search filters the brand table', async ({ page }) => {
    await fakeCatalog(page)
    await page.goto('/brands')
    await page.getByLabel('Search brands').fill('len')
    await expect(page.getByRole('row', { name: 'Edit Lenovo' })).toBeVisible()
    await expect(page.getByRole('row', { name: 'Edit ASUS' })).toHaveCount(0)
  })
})

test.describe('image upload', () => {
  test('rejects a file over 5 MB and a wrong type before anything is sent', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await page.goto('/brands')
    await page.getByRole('button', { name: 'New brand' }).click()
    const dialog = page.getByRole('dialog', { name: 'New brand' })
    const input = dialog.getByTestId('brands-file-input')

    await input.setInputFiles({ name: 'huge.png', mimeType: 'image/png', buffer: Buffer.alloc(6 * 1024 * 1024, 1) })
    await expect(dialog.getByRole('alert')).toHaveText('“huge.png” is 6.0 MB. The limit is 5 MB.')
    await input.setInputFiles({ name: 'anim.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') })
    await expect(dialog.getByRole('alert')).toHaveText('“anim.gif” isn’t a JPEG, PNG, WebP or AVIF image.')
    await input.setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') })
    await expect(dialog.getByRole('alert')).toContainText('isn’t a JPEG, PNG, WebP or AVIF image')

    expect(fake.callsTo('POST', '/uploads/sign'), 'nothing signed').toHaveLength(0)
    expect(fake.callsTo('POST', '/uploads/local'), 'nothing uploaded').toHaveLength(0)
    await expect(dialog.getByRole('img', { name: 'Logo preview' })).toHaveCount(0)

    // exactly 5 MB is allowed
    await input.setInputFiles({ name: 'edge.webp', mimeType: 'image/webp', buffer: Buffer.alloc(5 * 1024 * 1024, 1) })
    await expect(dialog.getByRole('img', { name: 'Logo preview' })).toBeVisible()
    await expect(dialog.getByRole('alert')).toHaveCount(0)
  })

  test('is keyboard accessible, can be replaced and removed, and shows a server BAD_FILE', async ({ page }) => {
    const { fake } = await fakeCatalog(page)
    await page.goto('/brands')
    await page.getByRole('button', { name: 'New brand' }).click()
    const dialog = page.getByRole('dialog', { name: 'New brand' })

    const upload = dialog.getByRole('button', { name: 'Upload logo' })
    await upload.focus()
    const chooser = page.waitForEvent('filechooser')
    await page.keyboard.press('Enter')
    await (await chooser).setFiles(pngFile('first.png'))
    await expect(dialog.getByRole('img', { name: 'Logo preview' })).toHaveAttribute('src', /first\.png$/)

    const replace = page.waitForEvent('filechooser')
    await dialog.getByRole('button', { name: 'Replace' }).click()
    await (await replace).setFiles(pngFile('second.png'))
    await expect(dialog.getByRole('img', { name: 'Logo preview' })).toHaveAttribute('src', /second\.png$/)

    await dialog.getByRole('button', { name: 'Remove' }).click()
    await expect(dialog.getByRole('img', { name: 'Logo preview' })).toHaveCount(0)

    fake.failOnce('POST', /^\/uploads\/local$/, 400, 'BAD_FILE', 'The file is not a valid image.')
    await dialog.getByTestId('brands-file-input').setInputFiles(pngFile('broken.png'))
    await expect(dialog.getByRole('alert')).toHaveText('The file is not a valid image.')
    await expect(dialog.getByRole('img', { name: 'Logo preview' })).toHaveCount(0)
  })

  test('drag and drop uploads the dropped file', async ({ page }) => {
    await fakeCatalog(page)
    await page.goto('/brands')
    await page.getByRole('button', { name: 'New brand' }).click()
    const dialog = page.getByRole('dialog', { name: 'New brand' })
    const data = await page.evaluateHandle((bytes) => {
      const dt = new DataTransfer()
      dt.items.add(new File([new Uint8Array(bytes)], 'dropped.png', { type: 'image/png' }))
      return dt
    }, [...PNG_1PX])
    const zone = dialog.getByRole('button', { name: 'Upload logo' })
    await zone.dispatchEvent('dragover', { dataTransfer: data })
    await zone.dispatchEvent('drop', { dataTransfer: data })
    await expect(dialog.getByRole('img', { name: 'Logo preview' })).toHaveAttribute('src', /dropped\.png$/)
  })
})

test.describe('roles and small screens', () => {
  test('STAFF sees categories, specs and brands read-only', async ({ page }) => {
    const { fake } = await fakeCatalog(page, 'STAFF')
    await openCategories(page)
    await expect(page.getByRole('button', { name: 'New category' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^(Edit|Delete|Add subcategory)/ })).toHaveCount(0)
    await category(page, 'Laptops').getByRole('button', { name: 'Specs' }).click()
    const panel = page.getByRole('region', { name: 'Laptops specs' })
    await expect(panel.getByRole('listitem', { name: 'Spec Memory' })).toBeVisible()
    await expect(panel.getByRole('button', { name: /Add spec|Edit spec|Delete spec/ })).toHaveCount(0)

    await page.goto('/brands')
    await expect(page.getByRole('heading', { name: 'Brands' })).toBeVisible()
    await expect(page.getByText('ASUS', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'New brand' })).toHaveCount(0)
    await expect(page.getByRole('row', { name: 'Edit ASUS' })).toHaveCount(0)
    await page.getByText('ASUS', { exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(fake.calls.filter((c) => c.method !== 'GET')).toHaveLength(0)
  })

  test('390 px: categories (with specs open) and brands have no horizontal page scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await fakeCatalog(page)
    await openCategories(page)
    await category(page, 'Laptops').getByRole('button', { name: 'Specs' }).click()
    await expect(page.getByRole('listitem', { name: 'Spec Memory' })).toBeVisible()
    expect(await hasHorizontalScroll(page)).toBe(false)
    await page.getByRole('button', { name: 'New category' }).click()
    await expect(page.getByRole('dialog', { name: 'New category' })).toBeVisible()
    expect(await hasHorizontalScroll(page)).toBe(false)
    await page.keyboard.press('Escape')

    await page.goto('/brands')
    await expect(page.getByRole('row', { name: 'Edit ASUS' })).toBeVisible()
    expect(await hasHorizontalScroll(page)).toBe(false)
  })
})
