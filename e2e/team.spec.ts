import { expect, test, type Page } from '@playwright/test'
import { db, disconnectDb, userByEmail } from './db'
import { API_NOT_BUILT, apiBuilt } from './env'
import { USERS } from './fixtures'
import { CSRF, mockApiError, signIn } from './helpers'

const { owner, owner2, manager, accountant, staff } = USERS

test.afterAll(async () => {
  await disconnectDb()
})

async function openTeam(page: Page) {
  await page.goto('/team')
  await expect(page.getByRole('heading', { name: 'Team' })).toBeVisible()
  await expect(page.getByRole('row', { name: `Edit ${owner.name}` })).toBeVisible()
}

function addDialog(page: Page) {
  return page.getByRole('dialog', { name: 'Add team member' })
}

test.describe('team', () => {
  test.skip(!apiBuilt, API_NOT_BUILT)

  test.describe('owner', () => {
    test.beforeEach(async ({ page }) => {
      await signIn(page, owner)
    })

    test('adds a Staff member (appears without reload), edits the role, then disables them', async ({ page }) => {
      await openTeam(page)
      const usersFetches: string[] = []
      page.on('request', (r) => {
        if (r.method() === 'GET' && new URL(r.url()).pathname === '/api/users') usersFetches.push(r.url())
      })
      let navigations = 0
      page.on('framenavigated', (f) => {
        if (f === page.mainFrame()) navigations += 1
      })

      // Add
      await page.getByRole('button', { name: 'Add member' }).click()
      const dialog = addDialog(page)
      await expect(dialog).toBeVisible()
      await dialog.getByLabel('Full name').fill('Zara Khan')
      await dialog.getByLabel('Email').fill('Zara.Khan@Noctis.test')
      await expect(dialog.getByLabel('Role')).toHaveValue('STAFF')
      await dialog.getByLabel('Temporary password', { exact: true }).fill('zara-temp-pass-1')
      await dialog.getByRole('button', { name: 'Add member' }).click()

      await expect(dialog).toBeHidden()
      const row = page.getByRole('row', { name: 'Edit Zara Khan' })
      await expect(row).toBeVisible()
      await expect(row).toContainText('zara.khan@noctis.test')
      await expect(row).toContainText('Staff')
      await expect(row).toContainText('Active')
      await expect(page.getByText(/members · \d+ active/)).toContainText('active')
      expect(usersFetches, 'the list is updated from the POST answer, not refetched').toHaveLength(0)
      expect(navigations, 'no page reload').toBe(0)

      // Edit role
      await row.click()
      const edit = page.getByRole('dialog', { name: 'Edit Zara Khan' })
      await expect(edit).toBeVisible()
      await edit.getByLabel('Role').selectOption('MANAGER')
      await edit.getByRole('button', { name: 'Save changes' }).click()
      await expect(edit).toBeHidden()
      await expect(row).toContainText('Manager')
      expect((await userByEmail('zara.khan@noctis.test')).role).toBe('MANAGER')

      // Disable
      await row.click()
      await expect(edit).toBeVisible()
      const active = edit.getByRole('switch', { name: 'Active' })
      await expect(active).toHaveAttribute('aria-checked', 'true')
      await active.click()
      await expect(active).toHaveAttribute('aria-checked', 'false')
      await edit.getByRole('button', { name: 'Save changes' }).click()
      await expect(edit).toBeHidden()
      await expect(row).toContainText('Disabled')
      expect((await userByEmail('zara.khan@noctis.test')).active).toBe(false)
      expect(usersFetches).toHaveLength(0)

      // And the disabled member really can't sign in
      const login = await page.request.post('/api/auth/login', {
        headers: CSRF,
        data: { email: 'zara.khan@noctis.test', password: 'zara-temp-pass-1' },
      })
      expect(login.status()).toBe(401)
    })

    test('search filters the table and shows "No matches" for nothing', async ({ page }) => {
      await openTeam(page)
      await page.getByLabel('Search team').fill('accountant')
      await expect(page.getByRole('row', { name: `Edit ${accountant.name}` })).toBeVisible()
      await expect(page.getByRole('row', { name: `Edit ${owner.name}` })).toBeHidden()
      await page.getByLabel('Search team').fill('zzz-nobody')
      await expect(page.getByText('No matches')).toBeVisible()
      await page.getByRole('button', { name: 'Clear search' }).click()
      await expect(page.getByRole('row', { name: `Edit ${owner.name}` })).toBeVisible()
    })

    test('duplicate email shows the error on the email field', async ({ page }) => {
      await openTeam(page)
      await page.getByRole('button', { name: 'Add member' }).click()
      const dialog = addDialog(page)
      await dialog.getByLabel('Full name').fill('Another Bilal')
      await dialog.getByLabel('Email').fill(staff.email.toUpperCase())
      await dialog.getByLabel('Temporary password', { exact: true }).fill('long-enough-pass')
      await dialog.getByRole('button', { name: 'Add member' }).click()

      const email = dialog.getByLabel('Email')
      await expect(email).toHaveAttribute('aria-invalid', 'true')
      await expect(dialog.getByText('That email is already in use')).toBeVisible()
      await expect(email).toBeFocused()
      await expect(dialog).toBeVisible()
    })

    test('short password and empty name are rejected in the form', async ({ page }) => {
      await openTeam(page)
      let posts = 0
      page.on('request', (r) => {
        if (r.method() === 'POST' && r.url().endsWith('/api/users')) posts += 1
      })
      await page.getByRole('button', { name: 'Add member' }).click()
      const dialog = addDialog(page)
      await dialog.getByLabel('Email').fill('short@noctis.test')
      await dialog.getByLabel('Temporary password', { exact: true }).fill('1234567')
      await dialog.getByRole('button', { name: 'Add member' }).click()
      await expect(dialog.getByText('At least 8 characters', { exact: true })).toBeVisible()
      await expect(dialog.getByText('At least 2 characters')).toBeVisible()
      expect(posts).toBe(0)
    })

    test('owner cannot disable themself or change their own role', async ({ page }) => {
      await openTeam(page)
      await page.getByRole('row', { name: `Edit ${owner.name}` }).click()
      const edit = page.getByRole('dialog', { name: `Edit ${owner.name}` })
      await expect(edit.getByRole('switch', { name: 'Active' })).toBeDisabled()
      await expect(edit.getByText('You can’t disable your own account.')).toBeVisible()
      await expect(edit.getByLabel('Role')).toBeDisabled()

      // The API refuses it too (SELF_LOCK), whatever the client does
      const me = await userByEmail(owner.email)
      const res = await page.request.patch(`/api/users/${me.id}`, { headers: CSRF, data: { active: false } })
      expect(res.status()).toBe(400)
      expect((await res.json()).code).toBe('SELF_LOCK')
      expect((await userByEmail(owner.email)).active).toBe(true)
    })

    test('a SELF_LOCK answer is shown in the edit dialog', async ({ page }) => {
      await openTeam(page)
      const me = await userByEmail(owner.email)
      await mockApiError(
        page,
        `/users/${me.id}`,
        400,
        'SELF_LOCK',
        'You cannot change your own role or disable your own account',
      )
      await page.getByRole('row', { name: `Edit ${owner.name}` }).click()
      const edit = page.getByRole('dialog', { name: `Edit ${owner.name}` })
      await edit.getByLabel('Full name').fill('Ayesha Owner Khan')
      await edit.getByRole('button', { name: 'Save changes' }).click()
      await expect(edit.getByRole('alert')).toContainText('You cannot change your own role or disable your own account')
      await expect(edit).toBeVisible()
    })

    test('Escape closes the dialog without saving', async ({ page }) => {
      await openTeam(page)
      await page.getByRole('button', { name: 'Add member' }).click()
      await expect(addDialog(page)).toBeVisible()
      await addDialog(page).getByLabel('Full name').fill('Not Saved')
      await page.keyboard.press('Escape')
      await expect(addDialog(page)).toBeHidden()
      await expect(page.getByRole('row', { name: 'Edit Not Saved' })).toHaveCount(0)
    })
  })

  test.describe('roles without Team access', () => {
    for (const user of [staff, manager, accountant]) {
      test(`${user.role.toLowerCase()} sees no Team link and /team is Forbidden`, async ({ page }) => {
        await signIn(page, user)
        await page.goto('/')
        await expect(page.getByRole('button', { name: `Account menu for ${user.name}` })).toBeVisible()
        const nav = page.getByRole('navigation', { name: 'Main' })
        await expect(nav.getByRole('link', { name: 'Overview' })).toBeVisible()
        await expect(nav.getByText('Team', { exact: true })).toHaveCount(0)

        await page.goto('/team')
        await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
        await expect(page.getByRole('button', { name: 'Add member' })).toHaveCount(0)

        // The API agrees
        const res = await page.request.get('/api/users')
        expect(res.status()).toBe(403)
        expect((await res.json()).code).toBe('FORBIDDEN')
      })
    }

    test('an owner demoted while signed in gets the Forbidden view from the API 403', async ({ page }) => {
      await signIn(page, owner2)
      await page.goto('/')
      await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Team' })).toBeVisible()

      // Demoted behind their back: the cached session still says OWNER, the API says 403
      await db().user.update({ where: { email: owner2.email }, data: { role: 'STAFF' } })
      try {
        await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Team' }).click()
        await expect(page).toHaveURL('/team')
        await expect(page.getByRole('heading', { name: "You don't have access here" })).toBeVisible()
      } finally {
        await db().user.update({ where: { email: owner2.email }, data: { role: 'OWNER' } })
      }
    })
  })
})
