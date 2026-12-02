import { expect, request as playwrightRequest, type Page } from '@playwright/test'
import { API_URL } from './env'
import type { SeedUser } from './fixtures'

export const CSRF = { 'x-noctis-csrf': '1' }

/** Signs in through the API (same origin, so the browser context gets the nx_* cookies). */
export async function signIn(page: Page, user: Pick<SeedUser, 'email' | 'password'>) {
  const res = await page.request.post('/api/auth/login', {
    headers: CSRF,
    data: { email: user.email, password: user.password },
  })
  expect(res.status(), `API sign-in as ${user.email}`).toBe(200)
}

/** Fills and submits the real login form. */
export async function submitLogin(page: Page, email: string, password: string) {
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

export async function openAccountMenu(page: Page) {
  await page.getByRole('button', { name: /^Account menu for/ }).click()
  return page.getByRole('menu', { name: 'Account' })
}

/**
 * True when the API has a handler for this POST route (anything but 404). Used to skip specs for
 * backend features that are still being built.
 */
export async function apiHasRoute(path: string): Promise<boolean> {
  const api = await playwrightRequest.newContext()
  try {
    const res = await api.post(`${API_URL}${path}`, { headers: CSRF, data: {} })
    return res.status() !== 404
  } catch {
    return false
  } finally {
    await api.dispose()
  }
}

/** Answers one API call from the browser with a fixed error body (for states the real API can't produce on demand). */
export async function mockApiError(
  page: Page,
  path: string,
  status: number,
  code: string,
  message: string,
  fields?: Record<string, string>,
) {
  await page.route(`**/api${path}`, (route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ statusCode: status, code, message, fields }) }),
  )
}

export async function mockApiNoContent(page: Page, path: string) {
  await page.route(`**/api${path}`, (route) => route.fulfill({ status: 204, body: '' }))
}
