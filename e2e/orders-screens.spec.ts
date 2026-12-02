import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { addOrder, createOrdersState, iso, mockOrdersApi, PHONE, seedVariety } from './orders-helpers'

/**
 * Review screenshots of the orders pages (mocked data). Off by default:
 * E2E_SCREENSHOTS=<dir> npx playwright test e2e/orders-screens
 */
const OUT = process.env.E2E_SCREENSHOTS

function richState() {
  const state = createOrdersState('OWNER')
  seedVariety(state)
  const detail = addOrder(state, {
    status: 'PACKED',
    minutesAgo: 95,
    customer: { name: 'Ali Raza', phone: '+923001234567', email: 'ali.raza@example.pk', orderCount: 4, hasAccount: true },
    address: 'House 12, Street 4, Block C, Gulberg III',
    city: 'Lahore',
    items: [
      { productName: 'Aura 14', variantName: 'Obsidian · 16GB · 512GB', sku: 'NX-AURA14-16-512', unitPrice: 289_999_00, unitCost: 182_500_00, quantity: 1 },
      { productName: 'Vega 27 Display', variantName: 'Matte · 4K', sku: 'NX-VEGA27-MATTE', unitPrice: 139_000_00, unitCost: 96_500_00, quantity: 2 },
    ],
    discount: 15_000_00,
    discountCode: 'EID15',
    customerNote: 'Please call before coming, gate code 4411.',
  })
  detail.events.push(
    { id: 'n1', status: 'CONFIRMED', note: 'Called the customer, confirmed the address', visibleToCustomer: false, by: { id: 'u2', name: 'Bilal Staff' }, at: iso(70) },
    { id: 'n2', status: 'PACKED', note: 'Your order is packed and leaves tomorrow morning', visibleToCustomer: true, by: { id: 'u2', name: 'Bilal Staff' }, at: iso(40) },
  )
  return { state, detail }
}

async function shot(page: Page, name: string, fullPage = false) {
  await page.waitForTimeout(250)
  await page.screenshot({ path: path.join(OUT!, name), fullPage })
}

for (const [label, viewport] of [
  ['1440', { width: 1440, height: 900 }],
  ['390', PHONE],
] as const) {
  test.describe(`orders screenshots ${label}`, () => {
    test.skip(!OUT, 'set E2E_SCREENSHOTS=<dir> to write review screenshots')
    test.use({ viewport })

    test('list, detail, ship dialog, invoice', async ({ page }) => {
      const { state, detail } = richState()
      await mockOrdersApi(page, state)
      await page.goto('/orders')
      await expect(page.getByRole('row', { name: `Open ${detail.number}` })).toBeVisible()
      await shot(page, `orders-${label}.png`)

      await page.goto(`/orders/${detail.id}`)
      await expect(page.getByTestId('order-item').first()).toBeVisible()
      await shot(page, `order-detail-${label}.png`, true)

      await page.getByRole('group', { name: 'Order actions' }).getByRole('button', { name: 'Ship…' }).click()
      const ship = page.getByRole('dialog', { name: `Ship ${detail.number}` })
      await ship.getByLabel('Courier', { exact: true }).selectOption('TCS')
      await ship.getByLabel('Tracking number').fill('7731 2290 4410')
      await ship.getByLabel('Note (optional)').fill('Two boxes: laptop and display')
      await shot(page, `order-ship-dialog-${label}.png`)
      await page.keyboard.press('Escape')

      // The invoice scrolls inside its own overlay: a tall viewport shows the whole page
      await page.setViewportSize({ width: viewport.width, height: label === '390' ? 1500 : 1300 })
      await page.goto(`/orders/${detail.id}/invoice`)
      await expect(page.getByTestId('invoice-total')).toBeVisible()
      await shot(page, `order-invoice-${label}.png`)
    })
  })
}
