import { expect, test, type Locator, type Page } from '@playwright/test'
import { CONTENT_DEFAULTS, CONTENT_LABELS, type Role } from '../src/shared'
import { createContentState, mockContentApi, type ContentMockState } from './content-helpers'

/**
 * Site content editor against the in-memory API in content-helpers.ts (page.route).
 * Real-API flows are in content-api.spec.ts.
 */

const card = (page: Page, title: string) => page.getByRole('region', { name: title })
const status = (c: Locator) => c.getByTestId('content-status')

const SAVED_HERO = { badge: 'Winter drop — Studio 16 Frost', subtitle: 'Fresh stock for the cold months, delivered in 48 hours across Pakistan.' }

async function openContent(page: Page, role: Role = 'OWNER', state?: ContentMockState) {
  const api = await mockContentApi(page, state ?? createContentState(role, { hero: { value: SAVED_HERO, hoursAgo: 2 } }))
  await page.goto('/content')
  await expect(page.getByRole('heading', { level: 1, name: 'Site content' })).toBeVisible()
  await expect(card(page, 'Announcement bar')).toBeVisible()
  return api
}

/** "2026-12-20T23:59" for a datetime-local input, `days` from now in Karachi time. */
const karachiInput = (days: number, time = '23:59') => `${new Date(Date.now() + days * 86_400_000 + 5 * 3_600_000).toISOString().slice(0, 10)}T${time}`

async function fillMoney(field: Locator, rupees: string) {
  await field.click()
  await field.fill(rupees)
}

const puts = (api: { calls: { method: string }[] }) => api.calls.filter((c) => c.method === 'PUT' || c.method === 'DELETE')

test.describe('site content overview (mocked API)', () => {
  test('one card per block with its title and saved/default state', async ({ page }) => {
    await openContent(page)
    for (const title of Object.values(CONTENT_LABELS)) {
      const c = card(page, title)
      await expect(c.getByRole('heading', { level: 2, name: title })).toBeVisible()
      await expect(c.getByRole('button', { name: `Save ${title.toLowerCase()}` })).toBeDisabled()
    }
    await expect(status(card(page, 'Hero'))).toHaveText('Saved 2 hours ago')
    await expect(card(page, 'Hero').getByRole('button', { name: 'Reset to default' })).toBeEnabled()
    await expect(card(page, 'Hero').getByLabel('Badge')).toHaveValue(SAVED_HERO.badge)
    for (const title of ['Announcement bar', 'Deal of the week', 'Testimonials', 'Delivery fees']) {
      await expect(status(card(page, title))).toHaveText('Using default')
      await expect(card(page, title).getByRole('button', { name: 'Reset to default' })).toBeDisabled()
    }
    // Defaults are loaded into the fields
    const ann = card(page, 'Announcement bar')
    await expect(ann.getByRole('group', { name: /^Message \d$/ })).toHaveCount(4)
    await expect(ann.getByRole('group', { name: 'Message 1' }).getByLabel('Text')).toHaveValue(CONTENT_DEFAULTS.announcement.messages[0]!.text)
    await expect(card(page, 'Testimonials').getByRole('group', { name: /^Testimonial \d+$/ })).toHaveCount(5)
    await expect(card(page, 'Delivery fees').getByLabel('Delivery fee')).toHaveValue('500')
    await expect(card(page, 'Delivery fees').getByLabel('Free delivery over')).toHaveValue('100,000')
    await expect(card(page, 'Delivery fees').getByText('0 = never free')).toBeVisible()
  })
})

test('Google reviews: starts with the shop’s own page, add a review, save', async ({ page }) => {
  const api = await openContent(page)
  const c = card(page, 'Google reviews and map')
  const review = (n: number) => c.getByRole('group', { name: `Google review ${n}` })
  await expect(review(1).getByLabel('Name')).toHaveValue(CONTENT_DEFAULTS.googleReviews.items[0]!.name)
  await c.getByLabel('Google rating').fill('6')
  await c.getByRole('button', { name: 'Save google reviews and map' }).click()
  await expect(c.getByText('Like 4.9')).toBeVisible()
  expect(puts(api)).toHaveLength(0)
  await c.getByLabel('Google rating').fill('4.9')
  await c.getByLabel('Number of Google reviews').fill('3')
  await c.getByRole('button', { name: 'Add review' }).click()
  await review(3).getByLabel('Name').fill('Ayesha Khan')
  await review(3).getByLabel('Review (optional)').fill('Fast delivery to Karachi.')
  await c.getByRole('button', { name: 'Save google reviews and map' }).click()
  await expect(status(c)).toHaveText('Saved just now')
  expect(puts(api)[0]).toMatchObject({
    path: '/content/googleReviews',
    body: { rating: '4.9', total: 3, items: [{}, {}, { name: 'Ayesha Khan', rating: 5, when: '', text: 'Fast delivery to Karachi.' }] },
  })
})

test.describe('announcement bar (mocked API)', () => {
  test('happy path: edit, reorder, remove, add, toggle; preview follows; saves the whole list', async ({ page }) => {
    const api = await openContent(page)
    const c = card(page, 'Announcement bar')
    const preview = c.getByTestId('announcement-preview')
    const msg = (n: number) => c.getByRole('group', { name: `Message ${n}` })
    const [m1, m2, m3, m4] = CONTENT_DEFAULTS.announcement.messages

    await expect(preview).toContainText(m1!.text)
    await expect(preview).toContainText(m4!.text)
    await msg(1).getByLabel('Text').fill('Winter Sale — 15% off all ultrabooks')
    await expect(preview).toContainText('Winter Sale — 15% off all ultrabooks')
    await expect(c.getByText('Unsaved changes')).toBeVisible()

    await expect(msg(1).getByRole('button', { name: 'Move message 1 up' })).toBeDisabled()
    await expect(msg(4).getByRole('button', { name: 'Move message 4 down' })).toBeDisabled()
    await msg(4).getByRole('button', { name: 'Move message 4 up' }).click()
    await expect(msg(3).getByLabel('Text')).toHaveValue(m4!.text)
    await expect(msg(4).getByLabel('Text')).toHaveValue(m3!.text)
    await msg(2).getByRole('button', { name: 'Remove message 2' }).click()
    await expect(c.getByTestId('message-count')).toHaveText('3 of 10')
    await expect(msg(2).getByLabel('Text')).toHaveValue(m4!.text)
    await expect(c.locator(`input[value="${m2!.text}"]`)).toHaveCount(0)

    await c.getByRole('button', { name: 'Add message' }).click()
    await expect(msg(4).getByLabel('Text')).toBeFocused()
    await msg(4).getByLabel('Text').fill('New: Studio 16 in stock')
    await msg(4).getByLabel('Opens (optional)').fill('/shop?brand=noctis')

    // Colour and speed; the preview turns the text white on a dark bar
    await c.getByRole('button', { name: 'Use #1d4ed8' }).click()
    await expect(preview.locator('> div')).toHaveCSS('background-color', 'rgb(29, 78, 216)')
    await expect(preview.locator('> div')).toHaveCSS('color', 'rgb(255, 255, 255)')
    await c.getByLabel('Speed').selectOption('fast')

    await c.getByRole('switch', { name: 'Show the announcement bar' }).click()
    await expect(preview).toHaveText('Hidden on the website')
    await c.getByRole('switch', { name: 'Show the announcement bar' }).click()

    await c.getByRole('button', { name: 'Save announcement bar' }).click()
    await expect(status(c)).toHaveText('Saved just now')
    await expect(c.getByText('Unsaved changes')).toHaveCount(0)
    await expect(c.getByRole('button', { name: 'Save announcement bar' })).toBeDisabled()
    await expect(c.getByRole('button', { name: 'Reset to default' })).toBeEnabled()
    expect(api.calls.find((x) => x.method === 'PUT')).toMatchObject({
      path: '/content/announcement',
      body: {
        enabled: true,
        color: '#1d4ed8',
        speed: 'fast',
        messages: [
          { text: 'Winter Sale — 15% off all ultrabooks', target: 'offers' },
          { text: m4!.text, target: m4!.target },
          { text: m3!.text, target: m3!.target },
          { text: 'New: Studio 16 in stock', target: '/shop?brand=noctis' },
        ],
      },
    })
  })

  test('at most 10 messages, at least 1; empty new messages are caught before saving', async ({ page }) => {
    const api = await openContent(page)
    const c = card(page, 'Announcement bar')
    const add = c.getByRole('button', { name: 'Add message' })
    for (let n = 0; n < 6; n++) await add.click()
    await expect(c.getByTestId('message-count')).toHaveText('10 of 10')
    await expect(add).toBeDisabled()
    await expect(c.getByText('At most 10 messages.')).toBeVisible()

    // The new ones have no text
    await c.getByRole('button', { name: 'Save announcement bar' }).click()
    await expect(c.getByRole('group', { name: 'Message 5' }).getByText('Message is required')).toBeVisible()
    await expect(c.getByRole('group', { name: 'Message 10' }).getByText('Message is required')).toBeVisible()
    expect(puts(api)).toHaveLength(0)

    await c.getByRole('button', { name: 'Remove message 10' }).click()
    await expect(add).toBeEnabled()
    for (let n = 9; n > 1; n--) await c.getByRole('button', { name: `Remove message ${n}` }).click()
    await expect(c.getByTestId('message-count')).toHaveText('1 of 10')
    await expect(c.getByRole('button', { name: 'Remove message 1' })).toBeDisabled()
  })

  test('validation: bad link target and too-long text; server field errors land under the field', async ({ page }) => {
    const api = await openContent(page)
    const c = card(page, 'Announcement bar')
    const first = c.getByRole('group', { name: 'Message 1' })
    await first.getByLabel('Opens (optional)').fill('Not a target!')
    await first.getByLabel('Text').fill('x'.repeat(121))
    await c.getByRole('button', { name: 'Save announcement bar' }).click()
    await expect(first.getByText('Use /shop, offers or tel:+923001234567, or leave it empty')).toBeVisible()
    await expect(first.getByText('At most 120 characters')).toBeVisible()
    expect(puts(api)).toHaveLength(0)

    await first.getByLabel('Opens (optional)').fill('offers')
    await first.getByLabel('Text').fill('Flash sale tonight')
    api.override(async (req, route, url) => {
      if (req.method() !== 'PUT' || !url.pathname.endsWith('/content/announcement')) return false
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ statusCode: 400, code: 'VALIDATION', message: 'Check the highlighted fields', fields: { 'messages.0.text': 'Not allowed by the server' } }),
      })
      return true
    })
    await c.getByRole('button', { name: 'Save announcement bar' }).click()
    await expect(first.getByText('Not allowed by the server')).toBeVisible()
    await expect(status(c)).toHaveText('Using default')
  })
})

test.describe('hero, deal of the week and delivery fees (mocked API)', () => {
  test('hero saves; reset to default asks first, cancel sends nothing, confirm restores the default', async ({ page }) => {
    const api = await openContent(page)
    const c = card(page, 'Hero')
    await c.getByLabel('Badge').fill('Night drop — Aura 14 Carbon')
    await expect(c.getByText(`${SAVED_HERO.subtitle.length}/320`)).toBeVisible()
    await c.getByRole('button', { name: 'Save hero' }).click()
    await expect(status(c)).toHaveText('Saved just now')
    expect(api.calls.find((x) => x.method === 'PUT')?.body).toEqual({ badge: 'Night drop — Aura 14 Carbon', subtitle: SAVED_HERO.subtitle })

    await c.getByRole('button', { name: 'Reset to default' }).click()
    const confirm = page.getByRole('dialog', { name: 'Reset hero?' })
    await expect(confirm).toContainText("This can't be undone.")
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(confirm).toBeHidden()
    expect(api.calls.filter((x) => x.method === 'DELETE')).toHaveLength(0)

    await c.getByRole('button', { name: 'Reset to default' }).click()
    await confirm.getByRole('button', { name: 'Reset to default' }).click()
    await expect(confirm).toBeHidden()
    expect(api.calls.find((x) => x.method === 'DELETE')?.path).toBe('/content/hero')
    await expect(status(c)).toHaveText('Using default')
    await expect(c.getByLabel('Badge')).toHaveValue(CONTENT_DEFAULTS.hero.badge)
    await expect(c.getByLabel('Subtitle')).toHaveValue(CONTENT_DEFAULTS.hero.subtitle)
    await expect(c.getByRole('button', { name: 'Reset to default' })).toBeDisabled()
  })

  test('hero: empty badge and a failed reset are reported', async ({ page }) => {
    const api = await openContent(page)
    const c = card(page, 'Hero')
    await c.getByLabel('Badge').fill('   ')
    await c.getByRole('button', { name: 'Save hero' }).click()
    await expect(c.getByText('Badge is required')).toBeVisible()
    await c.getByRole('button', { name: 'Discard changes' }).click()
    await expect(c.getByLabel('Badge')).toHaveValue(SAVED_HERO.badge)
    await expect(c.getByText('Badge is required')).toHaveCount(0)

    api.override(async (req, route) => {
      if (req.method() !== 'DELETE') return false
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, code: 'INTERNAL', message: 'Database is down' }) })
      return true
    })
    await c.getByRole('button', { name: 'Reset to default' }).click()
    const confirm = page.getByRole('dialog', { name: 'Reset hero?' })
    await confirm.getByRole('button', { name: 'Reset to default' }).click()
    await expect(confirm.getByRole('alert')).toHaveText('Database is down')
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(status(c)).toHaveText('Saved 2 hours ago')
    expect(puts(api).filter((x) => x.method === 'PUT')).toHaveLength(0)
  })

  test('deal of the week: empty end = coming Sunday; percent 1–90; end date saves with +05:00, then clears to null', async ({ page }) => {
    const api = await openContent(page)
    const c = card(page, 'Deal of the week')
    await expect(c.getByLabel('Ends at', { exact: true })).toHaveValue('')
    await expect(c.getByTestId('deal-preview')).toContainText('up to 12% off')
    await expect(c.getByTestId('deal-preview')).toContainText('23:59 (the coming Sunday)')

    for (const bad of ['95', '0']) {
      await c.getByLabel('Percent off').fill(bad)
      await c.getByRole('button', { name: 'Save deal of the week' }).click()
      await expect(c.getByText('1 to 90', { exact: true })).toBeVisible()
    }
    expect(puts(api)).toHaveLength(0)

    await c.getByLabel('Percent off').fill('20')
    const ends = karachiInput(9, '21:00')
    await c.getByLabel('Ends at', { exact: true }).fill(ends)
    await expect(c.getByTestId('deal-preview')).toContainText('up to 20% off')
    await expect(c.getByTestId('deal-preview')).not.toContainText('coming Sunday')
    await c.getByRole('button', { name: 'Save deal of the week' }).click()
    await expect(status(c)).toHaveText('Saved just now')
    expect(api.calls.filter((x) => x.method === 'PUT').at(-1)?.body).toEqual({ enabled: true, endsAt: `${ends}:00+05:00`, percentOff: 20 })

    await c.getByRole('button', { name: 'Clear ends at' }).click()
    await c.getByRole('switch', { name: 'Show the deal of the week' }).click()
    await c.getByRole('button', { name: 'Save deal of the week' }).click()
    await expect(c.getByRole('button', { name: 'Save deal of the week' })).toBeDisabled()
    expect(api.calls.filter((x) => x.method === 'PUT').at(-1)?.body).toEqual({ enabled: false, endsAt: null, percentOff: 20 })
  })

  test('delivery fees: rupees in, paisa out; 0 = never free', async ({ page }) => {
    const api = await openContent(page)
    const c = card(page, 'Delivery fees')
    await expect(c.getByTestId('shipping-preview')).toHaveText('Delivery costs Rs 500; orders over Rs 100,000 ship free.')
    await fillMoney(c.getByLabel('Delivery fee'), '750')
    await fillMoney(c.getByLabel('Free delivery over'), '0')
    await expect(c.getByTestId('shipping-preview')).toHaveText('Delivery costs Rs 750 on every order — never free.')
    await c.getByRole('button', { name: 'Save delivery fees' }).click()
    await expect(status(c)).toHaveText('Saved just now')
    expect(api.calls.find((x) => x.method === 'PUT')).toMatchObject({ path: '/content/shipping', body: { flatFee: 750_00, freeOver: 0 } })

    await fillMoney(c.getByLabel('Delivery fee'), '0')
    await expect(c.getByTestId('shipping-preview')).toHaveText('Delivery is always free.')
    await c.getByLabel('Delivery fee').fill('')
    await c.getByRole('button', { name: 'Save delivery fees' }).click()
    await expect(c.getByRole('alert')).toBeVisible()
    expect(api.calls.filter((x) => x.method === 'PUT')).toHaveLength(1)
  })
})

test.describe('testimonials (mocked API)', () => {
  test('edit, rate, add one; empty quote and name are caught; preview follows the focused card', async ({ page }) => {
    const api = await openContent(page)
    const c = card(page, 'Testimonials')
    const item = (n: number) => c.getByRole('group', { name: `Testimonial ${n}` })
    const preview = c.getByTestId('testimonial-preview')
    const first = CONTENT_DEFAULTS.testimonials.items[0]!
    await expect(preview).toContainText(first.name)

    await item(2).getByLabel('Quote').click()
    await expect(preview).toContainText(CONTENT_DEFAULTS.testimonials.items[1]!.name)
    await item(2).getByRole('radio', { name: '3 stars' }).click()
    await expect(item(2).getByRole('radio', { name: '3 stars' })).toHaveAttribute('aria-checked', 'true')
    await expect(preview.getByRole('img', { name: '3 out of 5 stars' })).toBeVisible()

    // Negative: empty quote / name
    await item(1).getByLabel('Quote').fill('')
    await item(1).getByLabel('Name').fill('')
    await c.getByRole('button', { name: 'Save testimonials' }).click()
    await expect(item(1).getByText('At least 20 characters')).toBeVisible()
    await expect(item(1).getByText('Name is required')).toBeVisible()
    // Edge: 19 characters is still too short
    await item(1).getByLabel('Quote').fill('Fast and well made.')
    await expect(item(1).getByText('At least 20 characters')).toBeVisible()
    expect(puts(api)).toHaveLength(0)
    await item(1).getByLabel('Quote').fill(first.quote)
    await item(1).getByLabel('Name').fill(first.name)

    await c.getByRole('button', { name: 'Add testimonial' }).click()
    await expect(c.getByTestId('testimonial-count')).toHaveText('6 of 12')
    await item(6).getByLabel('Name').fill('Zainab Qureshi')
    await expect(preview).toContainText('Zainab Qureshi')
    await item(6).getByLabel('Role').fill('Video editor, Karachi')
    await item(6).getByLabel('Product').fill('Aura 14')
    await item(6).getByLabel('Quote').fill('Exports my 4K timelines twice as fast as my old laptop. Delivered the next day.')
    await item(6).getByRole('button', { name: 'Move testimonial 6 up' }).click()
    await c.getByRole('button', { name: 'Save testimonials' }).click()
    await expect(status(c)).toHaveText('Saved just now')

    const body = api.calls.find((x) => x.method === 'PUT')?.body as { items: { name: string; rating: number }[] }
    expect(body.items).toHaveLength(6)
    expect(body.items[1]!.rating).toBe(3)
    expect(body.items[4]).toEqual({ name: 'Zainab Qureshi', role: 'Video editor, Karachi', product: 'Aura 14', rating: 5, quote: 'Exports my 4K timelines twice as fast as my old laptop. Delivered the next day.' })
    expect(body.items[5]!.name).toBe(CONTENT_DEFAULTS.testimonials.items[4]!.name)
  })

  test('at most 12 testimonials and at least one', async ({ page }) => {
    await openContent(page)
    const c = card(page, 'Testimonials')
    const add = c.getByRole('button', { name: 'Add testimonial' })
    for (let i = 0; i < 7; i++) await add.click()
    await expect(c.getByTestId('testimonial-count')).toHaveText('12 of 12')
    await expect(add).toBeDisabled()
    await expect(c.getByText('At most 12 testimonials.')).toBeVisible()
    for (let n = 12; n > 1; n--) await c.getByRole('button', { name: `Remove testimonial ${n}` }).click()
    await expect(c.getByTestId('testimonial-count')).toHaveText('1 of 12')
    await expect(c.getByRole('button', { name: 'Remove testimonial 1' })).toBeDisabled()
  })
})

test.describe('site content behaviour and permissions (mocked API)', () => {
  test('saving one card keeps unsaved edits in another', async ({ page }) => {
    await openContent(page)
    const hero = card(page, 'Hero')
    await hero.getByLabel('Badge').fill('Unsaved badge text')
    const fees = card(page, 'Delivery fees')
    await fillMoney(fees.getByLabel('Delivery fee'), '650')
    await fees.getByRole('button', { name: 'Save delivery fees' }).click()
    await expect(status(fees)).toHaveText('Saved just now')
    await expect(hero.getByLabel('Badge')).toHaveValue('Unsaved badge text')
    await expect(hero.getByText('Unsaved changes')).toBeVisible()
  })

  for (const role of ['OWNER', 'MANAGER'] as const) {
    test(`${role} can edit site content`, async ({ page }) => {
      await openContent(page, role)
      await expect(page.locator('[data-content-key]')).toHaveCount(Object.keys(CONTENT_LABELS).length)
    })
  }

  for (const role of ['ACCOUNTANT', 'STAFF'] as const) {
    test(`${role} is shown the forbidden page and the API is never asked`, async ({ page }) => {
      const api = await mockContentApi(page, createContentState(role))
      await page.goto('/content')
      await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
      expect(api.calls.filter((x) => x.path.startsWith('/content'))).toHaveLength(0)
    })
  }

  test('an API 403 shows the forbidden page', async ({ page }) => {
    const api = await mockContentApi(page, createContentState('MANAGER'))
    api.override(async (_req, route, url) => {
      if (!url.pathname.startsWith('/api/content')) return false
      await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ statusCode: 403, code: 'FORBIDDEN', message: 'Not allowed' }) })
      return true
    })
    await page.goto('/content')
    await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
  })

  test('phone width: no sideways page scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openContent(page)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
})

test.describe('slider (mocked API)', () => {
  const slide = (page: Page, n: number) => card(page, 'Slider').getByRole('group', { name: `Slide ${n}`, exact: true })

  test('edit, preview, reorder, hide, add and remove; saves the whole slider', async ({ page }) => {
    const api = await openContent(page)
    const c = card(page, 'Slider')
    await expect(c.getByTestId('slide-count')).toHaveText('3 of 8')
    const first = slide(page, 1)
    await first.getByLabel('Headline', { exact: true }).fill('More for')
    await first.getByLabel('Headline, orange line').fill('you.')
    await first.getByLabel('Button', { exact: true }).fill('Shop now')
    await expect(first.getByTestId('slide-preview')).toContainText('More foryou.')
    await expect(first.getByTestId('slide-preview')).toContainText('Shop now')
    await first.getByRole('button', { name: 'Move slide 1 down' }).click()
    await expect(slide(page, 2).getByRole('button', { name: 'More for you.' })).toHaveAttribute('aria-expanded', 'true')
    await slide(page, 2).getByRole('switch', { name: 'Show this slide' }).click()
    await expect(slide(page, 2).getByText('Hidden')).toBeVisible()
    await slide(page, 3).getByRole('button', { name: 'Remove slide 3' }).click()
    await c.getByLabel('Seconds per slide').fill('8')
    await c.getByRole('button', { name: 'Save slider' }).click()
    await expect(status(c)).toContainText('Saved')

    const [laptops, audio] = CONTENT_DEFAULTS.slider.slides
    const put = puts(api)[0] as unknown as { path: string; body: unknown }
    expect(put.body).toEqual({ enabled: true, seconds: 8, slides: [audio, { ...laptops, title: 'More for', accent: 'you.', button: 'Shop now', visible: false }] })
  })

  test('a new slide needs a picture, and Save opens the slide with the mistake', async ({ page }) => {
    const api = await openContent(page)
    const c = card(page, 'Slider')
    await c.getByRole('button', { name: 'Add slide' }).click()
    await slide(page, 1).getByRole('button', { expanded: false }).first().click()
    await expect(slide(page, 4).getByLabel('Button', { exact: true })).toHaveCount(0)
    await c.getByRole('button', { name: 'Save slider' }).click()
    await expect(slide(page, 4).getByText('Add a picture')).toBeVisible()
    expect(puts(api)).toHaveLength(0)
  })
})
