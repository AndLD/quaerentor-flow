import { type Browser, expect, type Locator, type Page, test } from '@playwright/test'
import {
  acceptTerms,
  chooseAtGoogle,
  createAccount,
  type Language,
  signInThroughApi,
  STUB_AUTHENTICATOR_CODE,
  uniqueEmail
} from './support/account'
import { adminOf, grant } from './support/admin'
import { TEXTS } from './support/texts'
import { expectTable } from './support/table'

// The admin area's shell, sign-in and pages of roles and admins (task 13.2, record 0005), against the built API and the stub of Cognito. The spec
// backend gives a role to an account by its email, as the first super-admin's command does on the server (apps/api/test/e2e/support/backend.mjs)
const TEXT = {
  uk: {
    nav: ['Огляд', 'Стан сервісу', 'Ролі', 'Адміни'],
    area: 'Адмін-панель',
    closed: 'Адмін-панель закрита',
    notFound: 'Сторінку не знайдено',
    roles: 'Ролі',
    table: 'Адміністратори',
    columns: ['Пошта', 'Ім’я', 'Застосунок для кодів', 'Ролі'],
    section: 'Ролі та адміністратори',
    overview: 'Спостереження',
    name: 'Назва',
    make: 'Створити роль',
    maker: 'Створити роль',
    edit: 'Змінити',
    save: 'Зберегти роль',
    email: 'Пошта',
    find: 'Знайти',
    give: 'Дати роль',
    giveLabel: 'Дати роль',
    take: 'Забрати',
    takeNow: 'зараз',
    manage: (email: string): string => `Керувати ролями: ${email}`,
    close: 'Закрити',
    noAuthenticator: 'В обліковому записі немає застосунку-автентифікатора',
    withoutCode: 'Цей сеанс відкрито без коду',
    signInAgain: 'Вийти й увійти знову',
    googleAlone: 'Ваш обліковий запис входить лише через Google',
    settings: 'Відкрити налаштування безпеки',
    mark: 'Немає застосунку-автентифікатора: цей адмін',
    needs: 'потрібні пароль і застосунок-автентифікатор',
    google: 'Продовжити з Google'
  },
  en: {
    nav: ['Overview', 'Dashboard', 'Roles', 'Admins'],
    area: 'Admin area',
    closed: 'The admin area is closed',
    notFound: 'Page not found',
    roles: 'Roles',
    table: 'Admins',
    columns: ['Email', 'Name', 'Authenticator app', 'Roles'],
    section: 'Roles and admins',
    overview: 'Monitoring',
    name: 'Name',
    make: 'Make the role',
    maker: 'Make a role',
    edit: 'Edit',
    save: 'Save the role',
    email: 'Email',
    find: 'Find',
    give: 'Give the role',
    giveLabel: 'Give a role',
    take: 'Take',
    takeNow: 'now',
    manage: (email: string): string => `Manage roles of ${email}`,
    close: 'Close',
    noAuthenticator: 'Your account has no authenticator app',
    withoutCode: 'This session was opened without the code',
    signInAgain: 'Sign out and sign in again',
    googleAlone: 'Your account signs in with Google alone',
    settings: 'Open the security settings',
    mark: 'No authenticator app: this admin',
    needs: 'needs a password and an authenticator app',
    google: 'Continue with Google'
  }
} as const satisfies Record<Language, object>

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
      await adminOf(page, language, ['dashboard.view'])

      await page.goto(`/${language}/admin`)
      expect(await links(page)).toEqual(text.nav.slice(0, 2))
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
      // The header stays one row, on a phone too: the title and the avatar share their middle
      const middle = async (part: Locator): Promise<number> => {
        const box = await part.boundingBox()
        return (box?.y ?? Number.NaN) + (box?.height ?? 0) / 2
      }
      const title = page.locator('header').getByText(text.area, { exact: true })
      const avatar = page.getByRole('button', { name: TEXTS[language].account, exact: true })
      expect(Math.abs((await middle(title)) - (await middle(avatar)))).toBeLessThan(2)
      await page.goto(`/${language}/admin/roles`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.closed)
      const refused = await page.request.get('/api/admin/roles')
      expect([refused.status(), ((await refused.json()) as { code: string }).code]).toEqual([
        403,
        'second_factor_required'
      ])
    })

    test('tells a person with a role but no authenticator app to turn one on, with the way to the security settings', async ({
      page
    }) => {
      const person = await createAccount(page.request, language, { label: 'plain-notice' })
      await signInThroughApi(page, person)
      await grant(page, person, ['dashboard.view'])

      await page.goto(`/${language}/admin`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.closed)
      await expect(page.getByText(text.noAuthenticator)).toBeVisible()
      await page.getByRole('link', { name: text.settings }).click()
      await expect(page).toHaveURL(`/${language}/app/settings/security`)
    })

    test('tells a person who signed in with Google that the area needs the password and the code', async ({ page }) => {
      const person = await adminOf(page, language, ['dashboard.view'])
      await page.request.delete('/api/session')

      await page.goto(`/${language}/sign-in`)
      await page.getByRole('link', { name: text.google }).click()
      await chooseAtGoogle(page, person.email)
      // The pool ends the first sign-in of an account it has just linked; the API begins it again, and the person chooses again
      await chooseAtGoogle(page, person.email)

      await page.goto(`/${language}/admin`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.closed)
      await expect(page.getByText(text.withoutCode)).toBeVisible()
      await expect(page.getByRole('link', { name: text.settings })).toHaveCount(0)
    })

    test('lets a session opened with the password, before the app was on, sign in again with the code', async ({
      page
    }) => {
      const person = await createAccount(page.request, language, { label: 'without-code' })
      await signInThroughApi(page, person)
      const on = await page.request.post('/api/account/authenticator', { data: { password: person.password } })
      expect(on.ok()).toBe(true)
      const code = { code: STUB_AUTHENTICATOR_CODE }
      expect((await page.request.post('/api/account/authenticator/confirm', { data: code })).ok()).toBe(true)
      await grant(page, person, ['dashboard.view'])

      await page.goto(`/${language}/admin`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.closed)
      await expect(page.getByText(text.withoutCode)).toBeVisible()
      await expect(page.getByText('Google')).toHaveCount(0)
      await page.getByRole('button', { name: text.signInAgain }).click()

      const form = TEXTS[language]
      await page.getByLabel(form.email, { exact: true }).fill(person.email)
      await page.getByLabel(form.password, { exact: true }).fill(person.password)
      await page.getByRole('button', { name: form.signIn }).click()
      await page.getByLabel(form.security.code).fill(STUB_AUTHENTICATOR_CODE)
      await page.getByRole('button', { name: form.signIn }).click()
      await expect(page).toHaveURL(`/${language}/admin`)
      await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(text.closed)
    })

    test('tells a person with Google alone to make a first password, with the way to the security settings', async ({
      page
    }) => {
      await page.goto(`/${language}/sign-up`)
      await page.getByRole('link', { name: text.google }).click()
      const email = uniqueEmail('google-admin')
      await chooseAtGoogle(page, email)
      await acceptTerms(page, language)
      await grant(page, { email, password: '', language }, ['dashboard.view'])

      await page.goto(`/${language}/admin`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.closed)
      await expect(page.getByText(text.googleAlone)).toBeVisible()
      await page.getByRole('link', { name: text.settings }).click()
      await expect(page).toHaveURL(`/${language}/app/settings/security`)
    })

    test('marks the admins without an authenticator app, and says what a given role needs', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['admins.manage'])
      const bare = await createAccount(page.request, language, { label: 'bare-admin' })
      const other = await pageOf(browser)
      await signInThroughApi(other, bare)
      await grant(other, bare, ['dashboard.view'])
      await other.context().close()

      await page.goto(`/${language}/admin/admins`)
      const card = (email: string): Locator =>
        page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: email }) })
      await expect(card(bare.email).getByText(text.mark)).toBeVisible()
      await page.getByRole('button', { name: text.manage(bare.email) }).click()
      await expect(page.getByRole('dialog').getByText(new RegExp(text.needs))).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('button', { name: text.manage(bare.email) })).toBeFocused()
      // Every admin of the shared store is listed: the others who passed the code carry no mark
      const marked = await page.getByText(text.mark).count()
      const listed = await page.getByRole('rowheader').count()
      await expectTable(page, text.table, text.columns)
      expect(marked).toBeLessThan(listed)
    })

    test('makes a role, gives it to a user with another one, and takes it away with that user losing its pages alone', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['roles.manage', 'admins.manage', 'dashboard.view'])
      const other = await pageOf(browser)
      const user = await adminOf(other, language, ['dashboard.view'])

      await page.goto(`/${language}/admin`)
      expect(await links(page)).toEqual([...text.nav])
      await page.goto(`/${language}/admin/roles`)
      const role = `keepers ${language} ${String(Date.now())}`
      await page.getByRole('button', { name: text.maker }).click()
      const maker = page.getByRole('dialog')
      await maker.getByLabel(text.name, { exact: true }).fill(role)
      // One section, ticked from the keyboard, and one permission more
      const section = page.getByRole('checkbox', { name: text.section })
      await section.focus()
      await page.keyboard.press('Space')
      await expect(page.getByRole('checkbox', { name: 'roles.manage' }).last()).toBeChecked()
      await expect(page.getByRole('checkbox', { name: 'admins.manage' }).last()).toBeChecked()
      await expect(section).toBeChecked()
      await page.getByRole('checkbox', { name: 'dashboard.view' }).last().check()
      await expect(page.getByRole('checkbox', { name: text.overview })).toHaveAttribute('aria-checked', 'mixed')
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      await maker.getByRole('button', { name: text.make }).click()
      await expect(maker).toHaveCount(0)
      await expect(page.getByRole('heading', { name: role })).toBeVisible()
      // The card of the role lists what it gives by the same sections
      const made = page.getByRole('region', { name: role })
      await expect(made.getByRole('term')).toHaveText([text.overview, text.section])
      // Its change opens in the same window, and Escape gives the focus back to the button
      const edit = made.getByRole('button', { name: text.edit })
      await edit.click()
      await expect(maker.getByLabel(text.name, { exact: true })).toHaveValue(role)
      await page.keyboard.press('Escape')
      await expect(edit).toBeFocused()
      await edit.click()
      await maker.getByRole('button', { name: text.save }).click()
      await expect(maker).toHaveCount(0)

      await page.goto(`/${language}/admin/admins`)
      await page.getByLabel(text.email).fill(user.email)
      await page.getByRole('button', { name: text.find }).click()
      // Every admin of the shared store is listed: the found user's own card is the one to act in
      const card = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: user.email }) })
      await expectTable(page, text.table, text.columns)
      // The window of the roles, opened and worked by the keyboard
      const manage = card.getByRole('button', { name: text.manage(user.email) })
      await manage.focus()
      await page.keyboard.press('Enter')
      const dialog = page.getByRole('dialog')
      await dialog.getByLabel(text.giveLabel).selectOption({ label: role })
      await dialog.getByRole('button', { name: text.give }).focus()
      await page.keyboard.press('Enter')
      await expect(dialog.getByRole('listitem').filter({ hasText: role })).toBeVisible()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
      ).toBe(true)

      // Two roles: the pages of both
      await other.goto(`/${language}/admin`)
      expect(await links(other)).toEqual([...text.nav])
      expect((await other.request.get('/api/admin/roles')).status()).toBe(200)

      await dialog.getByRole('button', { name: new RegExp(`${text.take}.*${role}|${role}.*${text.take}`) }).click()
      await dialog.getByRole('button', { name: new RegExp(text.takeNow) }).click()
      await expect(dialog.getByRole('listitem').filter({ hasText: role })).toHaveCount(0)
      await dialog.getByRole('button', { name: text.close }).click()
      await expect(dialog).toHaveCount(0)
      await expect(page.getByRole('rowheader', { name: user.email })).toBeVisible()

      // Taken: the next request is refused, and what the other role gives stays
      await other.goto(`/${language}/admin`)
      expect(await links(other)).toEqual(text.nav.slice(0, 2))
      expect((await other.request.get('/api/admin/roles')).status()).toBe(403)
      await other.context().close()
    })
  })
}
