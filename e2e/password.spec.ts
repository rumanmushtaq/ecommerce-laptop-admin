import { expect, test, type Page } from '@playwright/test'
import { createResetToken, disconnectDb, userByEmail } from './db'
import { API_NOT_BUILT, apiBuilt } from './env'
import { USERS } from './fixtures'
import { apiHasRoute, CSRF, mockApiError, mockApiNoContent, openAccountMenu, signIn, submitLogin } from './helpers'

const { owner, resetter, changer } = USERS
const NEUTRAL = "If an account exists for that email, we've sent a reset link."
const EXPIRED = 'This reset link has expired'
/** Long enough to pass the client's token check; never issued by the API. */
const FAKE_TOKEN = 'x'.repeat(43)

test.afterAll(async () => {
  await disconnectDb()
})

async function requestReset(page: Page, email: string) {
  await page.goto('/forgot-password')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
}

async function setNewPassword(page: Page, password: string, confirm = password) {
  await page.getByLabel('New password', { exact: true }).fill(password)
  await page.getByLabel('Confirm new password').fill(confirm)
  await page.getByRole('button', { name: 'Set new password' }).click()
}

/**
 * UI behaviour with the API answer fixed by page.route: runs even while the backend endpoints are
 * still being built.
 */
test.describe('password pages (UI, mocked API answers)', () => {
  test('login page links to /forgot-password, and it is public', async ({ page }) => {
    await page.goto('/login')
    await page.getByRole('link', { name: 'Forgot password?' }).click()
    await expect(page).toHaveURL('/forgot-password')
    await expect(page.getByRole('heading', { name: 'Forgot password' })).toBeVisible()
    await page.getByRole('link', { name: 'Back to sign in' }).click()
    await expect(page).toHaveURL('/login')
  })

  test('forgot-password: invalid email is rejected in the form', async ({ page }) => {
    await page.goto('/forgot-password')
    await page.getByRole('button', { name: 'Send reset link' }).click()
    await expect(page.getByText('Enter a valid email')).toBeVisible()
  })

  test('forgot-password: a 204 shows the neutral message', async ({ page }) => {
    await mockApiNoContent(page, '/auth/forgot-password')
    await requestReset(page, 'someone@noctis.test')
    await expect(page.getByRole('status').filter({ hasText: NEUTRAL })).toBeVisible()
    await page.getByRole('button', { name: 'Use a different email' }).click()
    await expect(page.getByLabel('Email')).toHaveValue('')
  })

  test('forgot-password: RATE_LIMITED shows a wait message, not the neutral one', async ({ page }) => {
    await mockApiError(page, '/auth/forgot-password', 429, 'RATE_LIMITED', 'Too many requests')
    await requestReset(page, 'someone@noctis.test')
    await expect(page.getByRole('alert').filter({ hasText: 'Too many reset requests. Wait a few minutes' })).toBeVisible()
    await expect(page.getByText(NEUTRAL)).toHaveCount(0)
  })

  test('reset-password: no token or a malformed token shows the expired state', async ({ page }) => {
    for (const url of ['/reset-password', '/reset-password?token=short']) {
      await page.goto(url)
      await expect(page.getByRole('heading', { name: EXPIRED })).toBeVisible()
      await expect(page.getByLabel('New password', { exact: true })).toHaveCount(0)
    }
    await page.getByRole('link', { name: 'Request a new link' }).click()
    await expect(page).toHaveURL('/forgot-password')
  })

  test('reset-password: confirm mismatch and short password are caught in the form', async ({ page }) => {
    let calls = 0
    page.on('request', (r) => {
      if (r.url().includes('/api/auth/reset-password')) calls += 1
    })
    await page.goto(`/reset-password?token=${FAKE_TOKEN}`)
    await setNewPassword(page, 'short', 'short')
    await expect(page.getByText('At least 8 characters', { exact: true })).toBeVisible()
    await setNewPassword(page, 'long-enough-1', 'long-enough-2')
    await expect(page.getByText('Passwords do not match')).toBeVisible()
    expect(calls).toBe(0)
  })

  test('reset-password: show/hide toggles the password text', async ({ page }) => {
    await page.goto(`/reset-password?token=${FAKE_TOKEN}`)
    const input = page.getByLabel('New password', { exact: true })
    await expect(input).toHaveAttribute('type', 'password')
    await page.getByRole('button', { name: 'Show password' }).first().click()
    await expect(input).toHaveAttribute('type', 'text')
    await page.getByRole('button', { name: 'Hide password' }).first().click()
    await expect(input).toHaveAttribute('type', 'password')
  })

  test('reset-password: INVALID_TOKEN switches to the expired state', async ({ page }) => {
    await mockApiError(page, '/auth/reset-password', 400, 'INVALID_TOKEN', 'This link is invalid or has expired')
    await page.goto(`/reset-password?token=${FAKE_TOKEN}`)
    await setNewPassword(page, 'brand-new-pass-1')
    await expect(page.getByRole('heading', { name: EXPIRED })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Request a new link' })).toHaveAttribute('href', '/forgot-password')
  })

  test('reset-password: success shows a message and a button to /login', async ({ page }) => {
    await mockApiNoContent(page, '/auth/reset-password')
    await page.goto(`/reset-password?token=${FAKE_TOKEN}`)
    await setNewPassword(page, 'brand-new-pass-1')
    await expect(page.getByRole('status').filter({ hasText: 'Your password has been changed.' })).toBeVisible()
    await page.getByRole('link', { name: 'Go to sign in' }).click()
    await expect(page).toHaveURL('/login')
  })

  test.describe('profile', () => {
    test.skip(!apiBuilt, API_NOT_BUILT)

    test.beforeEach(async ({ page }) => {
      await signIn(page, owner)
    })

    test('"Profile" in the user menu opens name, email and role', async ({ page }) => {
      await page.goto('/')
      const menu = await openAccountMenu(page)
      await menu.getByRole('menuitem', { name: 'Profile' }).click()
      await expect(page).toHaveURL('/profile')
      await expect(page.getByTestId('profile-name')).toHaveText(owner.name)
      await expect(page.getByTestId('profile-email')).toHaveText(owner.email)
      await expect(page.getByRole('main').getByText('Owner', { exact: true })).toBeVisible()
    })

    test('change-password: confirm mismatch and same-as-current are caught in the form', async ({ page }) => {
      await page.goto('/profile')
      await page.getByLabel('Current password').fill('same-password-1')
      await page.getByLabel('New password', { exact: true }).fill('same-password-1')
      await page.getByLabel('Confirm new password').fill('different-1')
      await page.getByRole('button', { name: 'Change password' }).click()
      await expect(page.getByText('Choose a different password')).toBeVisible()
      await page.getByLabel('New password', { exact: true }).fill('another-pass-1')
      await page.getByRole('button', { name: 'Change password' }).click()
      await expect(page.getByText('Passwords do not match')).toBeVisible()
    })

    test('change-password: WRONG_PASSWORD lands on the current-password field', async ({ page }) => {
      await mockApiError(page, '/auth/change-password', 400, 'WRONG_PASSWORD', 'Current password is incorrect', {
        currentPassword: 'Current password is incorrect',
      })
      await page.goto('/profile')
      await page.getByLabel('Current password').fill('not-my-password')
      await page.getByLabel('New password', { exact: true }).fill('another-pass-1')
      await page.getByLabel('Confirm new password').fill('another-pass-1')
      await page.getByRole('button', { name: 'Change password' }).click()
      await expect(page.getByLabel('Current password')).toHaveAttribute('aria-invalid', 'true')
      await expect(page.getByText('Current password is incorrect')).toBeVisible()
    })

    test('change-password: a 204 resets the form and shows the success note', async ({ page }) => {
      await mockApiNoContent(page, '/auth/change-password')
      await page.goto('/profile')
      await page.getByLabel('Current password').fill('whatever-1')
      await page.getByLabel('New password', { exact: true }).fill('another-pass-1')
      await page.getByLabel('Confirm new password').fill('another-pass-1')
      await page.getByRole('button', { name: 'Change password' }).click()
      await expect(page.getByRole('status').filter({ hasText: 'Password changed.' })).toBeVisible()
      await expect(page.getByLabel('Current password')).toHaveValue('')
      await expect(page.getByLabel('Confirm new password')).toHaveValue('')
    })
  })
})

/** Against the real API. Each block skips itself (with the reason) until the backend has the endpoint. */
test.describe('password flows (real API)', () => {
  test.skip(!apiBuilt, API_NOT_BUILT)

  test.describe('forgot-password', () => {
    test.beforeAll(async () => {
      test.skip(!(await apiHasRoute('/auth/forgot-password')), 'API has no POST /auth/forgot-password yet')
    })

    test('known and unknown emails get the same neutral message', async ({ page }) => {
      for (const email of [resetter.email, 'nobody-here@noctis.test']) {
        await requestReset(page, email)
        await expect(page.getByRole('status').filter({ hasText: NEUTRAL })).toBeVisible()
      }
    })
  })

  test.describe('reset-password', () => {
    test.beforeAll(async () => {
      test.skip(!(await apiHasRoute('/auth/reset-password')), 'API has no POST /auth/reset-password yet')
    })

    test('a token the API never issued shows the expired state', async ({ page }) => {
      await page.goto(`/reset-password?token=${FAKE_TOKEN}`)
      await setNewPassword(page, 'brand-new-pass-1')
      await expect(page.getByRole('heading', { name: EXPIRED })).toBeVisible()
    })

    test('a valid token sets the new password: new one works, old one fails, link is single-use', async ({ page }) => {
      const user = await userByEmail(resetter.email)
      const issued = await createResetToken(user.id)
      test.skip('skip' in issued, 'skip' in issued ? issued.skip : '')
      const { token } = issued as { token: string }
      const newPassword = 'reset-new-pass-1'

      await page.goto(`/reset-password?token=${token}`)
      await setNewPassword(page, newPassword)
      await expect(page.getByRole('status').filter({ hasText: 'Your password has been changed.' })).toBeVisible()

      const login = (password: string) =>
        page.request.post('/api/auth/login', { headers: CSRF, data: { email: resetter.email, password } })
      expect((await login(resetter.password)).status(), 'old password').toBe(401)

      await page.getByRole('link', { name: 'Go to sign in' }).click()
      await submitLogin(page, resetter.email, newPassword)
      await expect(page).toHaveURL('/')

      // Second use of the same link
      await page.goto(`/reset-password?token=${token}`)
      await setNewPassword(page, 'reset-third-pass-1')
      await expect(page.getByRole('heading', { name: EXPIRED })).toBeVisible()
    })
  })

  test.describe('profile change-password', () => {
    test.beforeAll(async () => {
      test.skip(!(await apiHasRoute('/auth/change-password')), 'API has no POST /auth/change-password yet')
    })

    test('wrong current password shows the field error', async ({ page }) => {
      await signIn(page, changer)
      await page.goto('/profile')
      await page.getByLabel('Current password').fill('definitely-wrong-1')
      await page.getByLabel('New password', { exact: true }).fill('changed-pass-1')
      await page.getByLabel('Confirm new password').fill('changed-pass-1')
      await page.getByRole('button', { name: 'Change password' }).click()
      await expect(page.getByLabel('Current password')).toHaveAttribute('aria-invalid', 'true')
    })

    test('success: stays signed in, then signs in with the new password only', async ({ page }) => {
      const newPassword = 'changed-pass-1'
      await signIn(page, changer)
      await page.goto('/profile')
      await page.getByLabel('Current password').fill(changer.password)
      await page.getByLabel('New password', { exact: true }).fill(newPassword)
      await page.getByLabel('Confirm new password').fill(newPassword)
      await page.getByRole('button', { name: 'Change password' }).click()
      await expect(page.getByRole('status').filter({ hasText: 'Password changed.' })).toBeVisible()

      // Still signed in (cookies rotated): another API call works
      await page.reload()
      await expect(page.getByTestId('profile-email')).toHaveText(changer.email)

      const menu = await openAccountMenu(page)
      await menu.getByRole('menuitem', { name: 'Log out' }).click()
      await expect(page).toHaveURL('/login')
      await submitLogin(page, changer.email, changer.password)
      await expect(page.getByRole('alert').filter({ hasText: 'Wrong email or password.' })).toBeVisible()
      await submitLogin(page, changer.email, newPassword)
      await expect(page).toHaveURL('/')
    })
  })
})
