import { expect, test } from '@playwright/test'
import { API_NOT_BUILT, apiBuilt } from './env'
import { USERS } from './fixtures'
import { mockApiError, openAccountMenu, signIn, submitLogin } from './helpers'

const { owner, disabled } = USERS
const WRONG = 'Wrong email or password.'

test.describe('auth', () => {
  test.skip(!apiBuilt, API_NOT_BUILT)

  test.describe('happy path', () => {
    test('owner signs in and the overview shows their name and role', async ({ page }) => {
      await page.goto('/login')
      await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
      await submitLogin(page, owner.email, owner.password)

      await expect(page).toHaveURL('/')
      const hero = page.getByRole('heading', { level: 1 })
      await expect(hero).toContainText('Ayesha')
      await expect(page.getByRole('main').getByText('Owner', { exact: true })).toBeVisible()
      await expect(page.getByRole('main').getByText(owner.email)).toBeVisible()
      await expect(page.getByRole('button', { name: `Account menu for ${owner.name}` })).toBeVisible()
    })

    test('log out returns to /login and the panel is closed again', async ({ page }) => {
      await signIn(page, owner)
      await page.goto('/')
      const menu = await openAccountMenu(page)
      await menu.getByRole('menuitem', { name: 'Log out' }).click()

      await expect(page).toHaveURL('/login')
      await page.goto('/team')
      await expect(page).toHaveURL('/login?next=%2Fteam')
    })

    test('a protected page while signed out redirects to /login?next=…', async ({ page }) => {
      await page.goto('/team')
      await expect(page).toHaveURL('/login?next=%2Fteam')
      await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
    })

    test('signing in with ?next returns to that page', async ({ page }) => {
      await page.goto('/team')
      await expect(page).toHaveURL(/\/login\?next=%2Fteam$/)
      await submitLogin(page, owner.email, owner.password)
      await expect(page).toHaveURL('/team')
      await expect(page.getByRole('heading', { name: 'Team' })).toBeVisible()
    })
  })

  test.describe('negative', () => {
    test('wrong password shows the credentials message', async ({ page }) => {
      await page.goto('/login')
      await submitLogin(page, owner.email, 'not-the-password')
      await expect(page.getByRole('alert').filter({ hasText: WRONG })).toBeVisible()
      await expect(page).toHaveURL('/login')
    })

    test('unknown email shows the same message (no account enumeration)', async ({ page }) => {
      await page.goto('/login')
      await submitLogin(page, 'nobody@noctis.test', owner.password)
      await expect(page.getByRole('alert').filter({ hasText: WRONG })).toBeVisible()
    })

    test('empty fields show the zod messages and send nothing', async ({ page }) => {
      let loginCalls = 0
      page.on('request', (r) => {
        if (r.url().includes('/api/auth/login')) loginCalls += 1
      })
      await page.goto('/login')
      await page.getByRole('button', { name: 'Sign in' }).click()
      await expect(page.getByText('Enter a valid email')).toBeVisible()
      await expect(page.getByText('Enter your password')).toBeVisible()
      await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true')
      expect(loginCalls).toBe(0)
    })

    test('a malformed email is rejected before calling the API', async ({ page }) => {
      await page.goto('/login')
      await submitLogin(page, 'owner-at-noctis', 'whatever')
      await expect(page.getByText('Enter a valid email')).toBeVisible()
    })

    test('a disabled user cannot sign in', async ({ page }) => {
      await page.goto('/login')
      await submitLogin(page, disabled.email, disabled.password)
      await expect(page.getByRole('alert').filter({ hasText: WRONG })).toBeVisible()
      await expect(page).toHaveURL('/login')
    })

    test('rate limiting (429) shows a wait message', async ({ page }) => {
      await mockApiError(page, '/auth/login', 429, 'RATE_LIMITED', 'ThrottlerException: Too Many Requests')
      await page.goto('/login')
      await submitLogin(page, owner.email, owner.password)
      await expect(page.getByRole('alert').filter({ hasText: 'Too many sign-in attempts' })).toBeVisible()
    })
  })

  test.describe('edge cases', () => {
    test('email with capitals and spaces still signs in', async ({ page }) => {
      await page.goto('/login')
      await submitLogin(page, '  OWNER@Noctis.TEST  ', owner.password)
      await expect(page).toHaveURL('/')
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Ayesha')
    })

    test('?next pointing at another site is ignored', async ({ page }) => {
      await page.goto('/login?next=//evil.example.com/steal')
      await submitLogin(page, owner.email, owner.password)
      await expect(page).toHaveURL('/')
    })

    test('a signed-in user opening /login goes to the overview', async ({ page }) => {
      await signIn(page, owner)
      await page.goto('/login')
      await expect(page).toHaveURL('/')
    })

    test('an expired access cookie is refreshed once and the page still loads', async ({ page, context }) => {
      await signIn(page, owner)
      await context.clearCookies({ name: 'nx_at' })
      const refreshes: string[] = []
      page.on('request', (r) => {
        if (r.url().endsWith('/api/auth/refresh')) refreshes.push(r.url())
      })

      await page.goto('/team')
      await expect(page.getByRole('heading', { name: 'Team' })).toBeVisible()
      await expect(page.getByRole('row', { name: `Edit ${owner.name}` })).toBeVisible()
      expect(refreshes).toHaveLength(1)
      expect((await context.cookies()).some((c) => c.name === 'nx_at')).toBe(true)
    })

    test('a revoked session ends on /login?next=… with the "session ended" note', async ({ page, context }) => {
      await context.addCookies([{ name: 'nx_rt', value: 'revoked-or-made-up-token', domain: '127.0.0.1', path: '/' }])
      await page.goto('/team')

      await expect(page).toHaveURL(/\/login\?next=%2Fteam&expired=1$/)
      await expect(page.getByText('Your session ended. Sign in again to continue.')).toBeVisible()

      // Signing in from there goes back to the page we were on
      await submitLogin(page, owner.email, owner.password)
      await expect(page).toHaveURL('/team')
    })
  })
})
