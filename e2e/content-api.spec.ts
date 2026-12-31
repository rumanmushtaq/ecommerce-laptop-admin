import { expect, test, type Page } from '@playwright/test'
import { CONTENT_DEFAULTS, type SiteContentMap } from '../src/shared'
import { pngFile } from './catalog-helpers'
import { db, disconnectDb, tableExists } from './db'
import { API_NOT_BUILT, apiBuilt } from './env'
import { USERS } from './fixtures'
import { CSRF, signIn } from './helpers'
import { seedCatalog, type SeededCatalog } from './inventory-helpers'
import { apiHasGetRoute } from './returns-helpers'

/**
 * Site content against the real API (noctis-api/dist on noctis_test): what the editor saves is what the public
 * GET /store/content answers, delivery fees change the checkout quote, and "Reset to default" removes the row.
 * Every row this spec writes is removed afterwards (checkout specs rely on the default delivery fees).
 * Skips itself, with the reason, until the backend has the phase 5 routes. UI-only cases are in content.spec.ts.
 */

let blocker: string | null = null
let catalog: SeededCatalog | undefined

async function phase5Blocker(): Promise<string | null> {
  if (!apiBuilt) return API_NOT_BUILT
  if (!(await apiHasGetRoute('/content'))) return 'API has no GET /content yet (noctis-api/dist not rebuilt with phase 5)'
  if (!(await apiHasGetRoute('/store/content'))) return 'API has no GET /store/content yet (noctis-api/dist not rebuilt with phase 5)'
  if (!(await tableExists('SiteContent'))) return 'table "SiteContent" does not exist in noctis_test yet'
  return null
}

const clearContent = () => db().$executeRawUnsafe(`DELETE FROM "SiteContent"`)

test.beforeAll(async () => {
  blocker = await phase5Blocker()
  if (blocker) return
  await clearContent()
  catalog = await seedCatalog([{ suffix: 'C1', name: '16GB / 512GB', stock: 20 }], 'Content')
})

test.afterAll(async () => {
  if (!blocker) {
    await clearContent()
    await catalog?.cleanup()
  }
  await disconnectDb()
})

test.beforeEach(() => {
  test.skip(Boolean(blocker), blocker ?? '')
})

const card = (page: Page, title: string) => page.getByRole('region', { name: title })

async function storeContent(page: Page): Promise<SiteContentMap> {
  const res = await page.request.get('/api/store/content')
  expect(res.status()).toBe(200)
  return (await res.json()) as SiteContentMap
}

async function openContent(page: Page) {
  await page.goto('/content')
  await expect(page.getByRole('heading', { level: 1, name: 'Site content' })).toBeVisible()
  await expect(card(page, 'Hero').getByLabel('Badge')).toBeVisible()
}

test.describe('site content (real API)', () => {
  test('MANAGER: a new slide with an uploaded picture reaches the website', async ({ page }) => {
    await signIn(page, USERS.manager)
    await openContent(page)
    const c = card(page, 'Slider')
    await c.getByRole('button', { name: 'Add slide' }).click()
    const slide = c.getByRole('group', { name: 'Slide 4', exact: true })
    await slide.getByTestId('slides-file-input').first().setInputFiles(pngFile('banner.png'))
    await expect(slide.getByRole('img', { name: 'Picture preview', exact: true })).toBeVisible()
    await slide.getByLabel('Headline', { exact: true }).fill('E2E slide')
    await slide.getByLabel('Button', { exact: true }).fill('Shop')
    await slide.getByLabel('Button opens', { exact: true }).fill('/shop')
    await c.getByRole('button', { name: 'Save slider' }).click()
    await expect(c.getByTestId('content-status')).toHaveText('Saved just now')
    const { slider } = await storeContent(page)
    expect(slider.slides).toHaveLength(4)
    expect(slider.slides[3]).toMatchObject({ title: 'E2E slide', target: '/shop', visible: true, phoneImage: null })
    expect(slider.slides[3]!.image.url).toMatch(/^\/api\/uploads\/slides\//)
    expect((await page.request.get(slider.slides[3]!.image.url)).status()).toBe(200)
  })

  test('OWNER: hero and announcement saved on screen reach the public store content; reset removes the row', async ({ page }) => {
    await signIn(page, USERS.owner)
    await openContent(page)
    const hero = card(page, 'Hero')
    await expect(hero.getByTestId('content-status')).toHaveText('Using default')
    await hero.getByLabel('Badge').fill('E2E badge — Studio 16 Frost')
    await hero.getByRole('button', { name: 'Save hero' }).click()
    await expect(hero.getByTestId('content-status')).toHaveText('Saved just now')

    const ann = card(page, 'Announcement bar')
    await ann.getByRole('group', { name: 'Message 1' }).getByLabel('Text').fill('E2E: free delivery this weekend')
    await ann.getByRole('group', { name: 'Message 1' }).getByLabel('Opens (optional)').fill('/shop?sort=new')
    await ann.getByRole('button', { name: 'Remove message 4' }).click()
    await ann.getByRole('button', { name: 'Save announcement bar' }).click()
    await expect(ann.getByTestId('content-status')).toHaveText('Saved just now')

    const site = await storeContent(page)
    expect(site.hero).toEqual({ badge: 'E2E badge — Studio 16 Frost', subtitle: CONTENT_DEFAULTS.hero.subtitle })
    expect(site.announcement.messages).toHaveLength(3)
    expect(site.announcement.messages[0]).toEqual({ text: 'E2E: free delivery this weekend', target: '/shop?sort=new' })

    // A reload shows the saved values
    await page.reload()
    await expect(card(page, 'Hero').getByLabel('Badge')).toHaveValue('E2E badge — Studio 16 Frost')
    await expect(card(page, 'Hero').getByTestId('content-status')).toContainText('Saved')

    await card(page, 'Hero').getByRole('button', { name: 'Reset to default' }).click()
    const confirm = page.getByRole('dialog', { name: 'Reset hero?' })
    await confirm.getByRole('button', { name: 'Reset to default' }).click()
    await expect(confirm).toBeHidden()
    await expect(card(page, 'Hero').getByTestId('content-status')).toHaveText('Using default')
    await expect(card(page, 'Hero').getByLabel('Badge')).toHaveValue(CONTENT_DEFAULTS.hero.badge)
    expect((await storeContent(page)).hero).toEqual(CONTENT_DEFAULTS.hero)
    const rows: unknown[] = await db().$queryRawUnsafe(`SELECT 1 FROM "SiteContent" WHERE "key" = 'hero'`)
    expect(rows).toHaveLength(0)
  })

  test('MANAGER: delivery fees change the checkout quote; 0 = never free; reset brings back free delivery', async ({ page }) => {
    await signIn(page, USERS.manager)
    const lines = [{ variantId: catalog!.variants[0]!.id, quantity: 1 }]
    const quote = async () => {
      const res = await page.request.post('/api/checkout/quote', { headers: CSRF, data: { lines } })
      expect(res.status(), await res.text()).toBe(200)
      return (await res.json()) as { subtotal: number; shippingFee: number; total: number }
    }
    // Default: Rs 300,000 is over the free limit
    expect((await quote()).shippingFee).toBe(0)

    await openContent(page)
    const fees = card(page, 'Delivery fees')
    await fees.getByLabel('Delivery fee').click()
    await fees.getByLabel('Delivery fee').fill('750')
    await fees.getByLabel('Free delivery over').click()
    await fees.getByLabel('Free delivery over').fill('0')
    await fees.getByRole('button', { name: 'Save delivery fees' }).click()
    await expect(fees.getByTestId('content-status')).toHaveText('Saved just now')
    expect((await storeContent(page)).shipping).toEqual({ flatFee: 750_00, freeOver: 0 })
    const paid = await quote()
    expect(paid.shippingFee).toBe(750_00)
    expect(paid.total).toBe(paid.subtotal + 750_00)

    await fees.getByRole('button', { name: 'Reset to default' }).click()
    await page.getByRole('dialog', { name: 'Reset delivery fees?' }).getByRole('button', { name: 'Reset to default' }).click()
    await expect(fees.getByTestId('content-status')).toHaveText('Using default')
    await expect(fees.getByLabel('Delivery fee')).toHaveValue('500')
    expect((await quote()).shippingFee).toBe(0)
  })

  test('the API checks each block: bad values and unknown keys are refused', async ({ page }) => {
    await signIn(page, USERS.owner)
    const bad = await page.request.put('/api/content/testimonials', {
      headers: CSRF,
      data: { items: [{ name: 'A', role: 'B', product: 'C', rating: 6, quote: 'short' }] },
    })
    expect(bad.status()).toBe(400)
    expect(((await bad.json()) as { code: string }).code).toBe('VALIDATION')
    const unknown = await page.request.put('/api/content/footer', { headers: CSRF, data: {} })
    expect(unknown.status()).toBe(404)
    // Nothing was stored
    expect((await storeContent(page)).testimonials).toEqual(CONTENT_DEFAULTS.testimonials)
  })

  for (const user of [USERS.accountant, USERS.staff]) {
    test(`${user.role}: forbidden page, and the API answers 403`, async ({ page }) => {
      await signIn(page, user)
      await page.goto('/content')
      await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
      expect((await page.request.get('/api/content')).status()).toBe(403)
      expect((await page.request.put('/api/content/hero', { headers: CSRF, data: CONTENT_DEFAULTS.hero })).status()).toBe(403)
    })
  }
})
