import { expect, test } from '@playwright/test'
import path from 'node:path'
import { fakeCatalog } from './catalog-helpers'

/**
 * Review screenshots of the catalog pages (seeded fake catalog) at 1440 and 390 px.
 * Skipped unless ADMIN_SCREENSHOTS_DIR is set:  ADMIN_SCREENSHOTS_DIR=/tmp/shots npx playwright test e2e/catalog-screens
 */
const dir = process.env.ADMIN_SCREENSHOTS_DIR

for (const width of [1440, 390]) {
  test.describe(`screenshots ${width}`, () => {
    test.skip(!dir, 'set ADMIN_SCREENSHOTS_DIR to write review screenshots')
    test.use({ viewport: { width, height: width === 390 ? 844 : 900 } })

    test(`catalog pages at ${width}px`, async ({ page }) => {
      const { fake } = await fakeCatalog(page)
      const shot = (name: string, fullPage = true) => page.screenshot({ path: path.join(dir!, `${name}-${width}.png`), fullPage })

      await page.goto('/categories')
      await expect(page.getByRole('listitem', { name: 'Laptops', exact: true })).toBeVisible()
      await page.getByRole('listitem', { name: 'Laptops', exact: true }).getByRole('button', { name: 'Specs' }).click()
      await expect(page.getByRole('listitem', { name: 'Spec Memory' })).toBeVisible()
      await page.waitForLoadState('networkidle')
      await shot('categories')

      await page.goto('/brands')
      await expect(page.getByRole('row', { name: 'Edit ASUS' })).toBeVisible()
      await page.waitForLoadState('networkidle')
      await shot('brands', false)

      await page.goto('/products')
      await expect(page.getByRole('row', { name: 'Open ASUS ROG Zephyrus G14' })).toBeVisible()
      await page.waitForLoadState('networkidle')
      await shot('products', false)

      await page.goto(`/products/${fake.products[0]!.id}`)
      await expect(page.getByRole('group', { name: 'Variant 2', exact: true })).toBeVisible()
      await page.getByRole('region', { name: 'Basics' }).getByLabel('Badge (optional)').fill('New')
      await page.waitForLoadState('networkidle')
      await shot('product-editor')
      await shot('product-editor-viewport', false)
    })
  })
}
