import { expect, test } from '@playwright/test'

test('asking for a reset link before the page scripts arrive never puts the email in the URL', async ({ page }) => {
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/_next/static/**/*.js', async (route) => {
    await released
    await route.continue().catch(() => {})
  })
  const urls: string[] = []
  page.on('request', (r) => urls.push(r.url()))
  await page.goto('/forgot-password', { waitUntil: 'commit' })
  const email = page.locator('input[name=email]')
  await email.fill('owner@example.test')
  await email.press('Enter')
  await page.waitForTimeout(500)
  release()
  await expect(page).toHaveURL(/\/forgot-password$/)
  expect(urls.filter((u) => u.includes('email='))).toEqual([])
})
