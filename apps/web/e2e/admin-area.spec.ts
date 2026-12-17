import { type Browser, expect, type Page, test } from '@playwright/test'
import {
  createAccount,
  type Account,
  type Language,
  signInThroughApi,
  STUB_AUTHENTICATOR_CODE
} from './support/account'

// The admin area's shell, sign-in and pages of roles and admins (task 13.2, record 0005), against the built API and the stub of Cognito. The spec
// backend gives a role to an account by its email, as the first super-admin's command does on the server (apps/api/test/e2e/support/backend.mjs)
const ADMIN_URL = 'http://127.0.0.1:3105'

const TEXT = {
  uk: {
    nav: ['Огляд', 'Ролі', 'Адміни'],
    closed: 'Адмін-панель закрита',
    notFound: 'Сторінку не знайдено',
    roles: 'Ролі',
    name: 'Назва',
    make: 'Створити роль',
    email: 'Пошта',
    find: 'Знайти',
    give: 'Дати роль',
    giveLabel: 'Дати роль',
    take: 'Забрати',
    takeNow: 'зараз'
  },
  en: {
    nav: ['Overview', 'Roles', 'Admins'],
    closed: 'The admin area is closed',
    notFound: 'Page not found',
    roles: 'Roles',
    name: 'Name',
    make: 'Make the role',
    email: 'Email',
    find: 'Find',
    give: 'Give the role',
    giveLabel: 'Give a role',
    take: 'Take',
    takeNow: 'now'
  }
} as const satisfies Record<Language, object>

const grant = async (page: Page, { email }: Account, permissions: readonly string[]): Promise<void> => {
  const answer = await page.request.post(
    `${ADMIN_URL}/?grantRole=${encodeURIComponent(email)}&permissions=${permissions.join(',')}`
  )
  expect(answer.status()).toBe(204)
}

/** An account with a role of these permissions, signed in with the code of its authenticator app, as the admin area accepts it. */
async function adminOf(page: Page, language: Language, permissions: readonly string[]): Promise<Account> {
  const account = await createAccount(page.request, language, { label: 'admin' })
  await signInThroughApi(page, account)
  expect((await page.request.post('/api/account/authenticator', { data: { password: account.password } })).ok()).toBe(
    true
  )
  const code = { code: STUB_AUTHENTICATOR_CODE }
  expect((await page.request.post('/api/account/authenticator/confirm', { data: code })).ok()).toBe(true)
  await grant(page, account, permissions)
  await page.request.delete('/api/session')
  const waiting = await page.request.post('/api/session', {
    data: { email: account.email, password: account.password }
  })
  expect(waiting.status()).toBe(403)
  expect((await page.request.post('/api/session/second-factor', { data: code })).ok()).toBe(true)
  return account
}

async function pageOf(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage()
}

const links = (page: Page): Promise<(string | null)[]> => page.locator('aside nav a').allTextContents()

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the admin area in ${language}`, () => {
    test('does not exist for a person with no role, whose endpoints refuse', async ({ page }) => {
      const person = await createAccount(page.request, language)
      await signInThroughApi(page, person)

      expect((await page.goto(`/${language}/admin`))?.status()).toBe(404)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.notFound)
      expect((await page.request.get('/api/admin/roles')).status()).toBe(403)
    })

    test('shows the pages of a permission to its holder only, and refuses its endpoint without it', async ({
      page
    }) => {
      await adminOf(page, language, ['users.view'])

      await page.goto(`/${language}/admin`)
      expect(await links(page)).toEqual([text.nav[0]])
      for (const path of ['roles', 'admins']) {
        // The page is checked under the shell, which has been sent already: the page that does not exist is told in its words
        await page.goto(`/${language}/admin/${path}`)
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.notFound)
      }
      expect((await page.request.get('/api/admin/roles')).status()).toBe(403)
      expect((await page.request.get('/api/admin/admins')).status()).toBe(403)
    })

    test('is closed to a session that did not pass the authenticator app, whatever its roles hold', async ({
      page
    }) => {
      const person = await createAccount(page.request, language, { label: 'plain' })
      await signInThroughApi(page, person)
      await grant(page, person, ['roles.manage', 'admins.manage'])

      expect((await page.goto(`/${language}/admin`))?.status()).toBe(200)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.closed)
      await expect(page.getByRole('link', { name: text.roles })).toHaveCount(0)
      await page.goto(`/${language}/admin/roles`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.closed)
      const refused = await page.request.get('/api/admin/roles')
      expect([refused.status(), ((await refused.json()) as { code: string }).code]).toEqual([
        403,
        'second_factor_required'
      ])
    })

    test('makes a role, gives it to a user with another one, and takes it away with that user losing its pages alone', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['roles.manage', 'admins.manage', 'users.view'])
      const other = await pageOf(browser)
      const user = await adminOf(other, language, ['users.view'])

      await page.goto(`/${language}/admin`)
      expect(await links(page)).toEqual([...text.nav])
      await page.goto(`/${language}/admin/roles`)
      const role = `keepers ${language} ${String(Date.now())}`
      await page.getByLabel(text.name, { exact: true }).last().fill(role)
      await page.getByLabel('roles.manage').last().check()
      await page.getByRole('button', { name: text.make }).click()
      await expect(page.getByRole('heading', { name: role })).toBeVisible()

      await page.goto(`/${language}/admin/admins`)
      await page.getByLabel(text.email).fill(user.email)
      await page.getByRole('button', { name: text.find }).click()
      // Every admin of the shared store is listed: the found user's own card is the one to act in
      const card = page.getByRole('heading', { name: user.email }).locator('xpath=ancestor::section[1]')
      await card.getByLabel(text.giveLabel).selectOption({ label: role })
      await card.getByRole('button', { name: text.give }).click()
      await expect(card.getByRole('listitem').filter({ hasText: role })).toBeVisible()

      // Two roles: the pages of both
      await other.goto(`/${language}/admin`)
      expect(await links(other)).toEqual([text.nav[0], text.nav[1]])
      expect((await other.request.get('/api/admin/roles')).status()).toBe(200)

      await page
        .getByRole('button', { name: new RegExp(`${text.take}.*${role}|${role}.*${text.take}`) })
        .first()
        .click()
      await page.getByRole('button', { name: new RegExp(text.takeNow) }).click()
      await expect(page.getByRole('heading', { name: user.email })).toBeVisible()

      // Taken: the next request is refused, and what the other role gives stays
      await other.goto(`/${language}/admin`)
      expect(await links(other)).toEqual([text.nav[0]])
      expect((await other.request.get('/api/admin/roles')).status()).toBe(403)
      await other.context().close()
    })
  })
}
