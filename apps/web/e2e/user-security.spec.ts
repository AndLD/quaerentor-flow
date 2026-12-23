import { type Browser, expect, type Page, test } from '@playwright/test'
import { type Account, type Language, signedInAccount, STUB_AUTHENTICATOR_CODE } from './support/account'
import { adminOf } from './support/admin'
import { noOverflow } from './support/bots'

// What an admin does to a user's sign-in and to the deletions that wait (task 13.11): the user is signed out everywhere, their multi-factor
// sign-in is reset, and an account that waits to be erased is erased now or kept. Each spec makes its own people and finds them by the email.

const TEXT = {
  uk: {
    search: 'Шукати',
    searchLabel: 'Пошта, ім’я чи ідентифікатор',
    securityTitle: 'Безпека входу',
    signOut: 'Розлогінити скрізь',
    signOutNow: 'Розлогінити зараз',
    signedOut: 'Користувача розлогінено скрізь.',
    reset: 'Скинути багатофакторний вхід',
    resetNow: 'Скинути зараз',
    resetDone: /Багатофакторний вхід вимкнено/,
    deletionsTitle: 'Видалення',
    cancel: 'Скасувати видалення',
    cancelNow: 'Скасувати зараз',
    erase: 'Стерти зараз',
    eraseNow: 'Стерти остаточно',
    none: 'Жодне видалення не чекає.'
  },
  en: {
    search: 'Search',
    searchLabel: 'Email, name or id',
    securityTitle: 'Sign-in security',
    signOut: 'Sign out everywhere',
    signOutNow: 'Sign out now',
    signedOut: 'The user is signed out everywhere.',
    reset: 'Reset multi-factor sign-in',
    resetNow: 'Reset now',
    resetDone: /The multi-factor sign-in is turned off/,
    deletionsTitle: 'Deletions',
    cancel: 'Cancel the deletion',
    cancelNow: 'Cancel it now',
    erase: 'Erase now',
    eraseNow: 'Erase for good',
    none: 'No deletion waits.'
  }
} as const satisfies Record<Language, object>

/** What the sign-in takes of an account. */
const credentialsOf = ({ email, password }: Account): { email: string; password: string } => ({ email, password })

/** A person in a browser of their own. */
async function person(browser: Browser, language: Language): Promise<{ page: Page; account: Account }> {
  const page = await (await browser.newContext()).newPage()
  return { page, account: await signedInAccount(page, language) }
}

/** The person asks to delete their account, with their password. */
async function asksToDelete(page: Page, { password }: Account): Promise<void> {
  expect((await page.request.post('/api/account/deletion', { data: { password } })).ok()).toBe(true)
}

/** The deletion of the person's account on the page of the pending deletions. */
const itemOf = (page: Page, { email }: Account): ReturnType<Page['getByRole']> =>
  page.getByRole('listitem').filter({ hasText: email })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the security and the deletions of users in the admin area in ${language}`, () => {
    test('resets the multi-factor sign-in of a person who lost their phone, and signs them out everywhere', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['users.view', 'users.security'])
      const { page: user, account } = await person(browser, language)
      expect(
        (await user.request.post('/api/account/authenticator', { data: { password: account.password } })).ok()
      ).toBe(true)
      const code = { code: STUB_AUTHENTICATOR_CODE }
      expect((await user.request.post('/api/account/authenticator/confirm', { data: code })).ok()).toBe(true)
      const signIn = async (): Promise<number> =>
        (await (await browser.newContext()).request.post('/api/session', { data: credentialsOf(account) })).status()
      expect(await signIn()).toBe(403)

      await page.goto(`/${language}/admin/users`)
      await page.getByLabel(text.searchLabel).fill(account.email)
      await page.getByRole('button', { name: text.search }).click()
      await page.getByRole('link', { name: account.email }).click()
      const card = page.getByRole('region', { name: text.securityTitle })
      await card.getByRole('button', { name: text.reset }).click()
      await noOverflow(page)
      await card.getByRole('button', { name: text.resetNow }).click()
      await expect(card.getByText(text.resetDone)).toBeVisible()

      // The password alone signs them in now, and their session was not ended by it
      expect(await signIn()).toBe(200)
      expect((await user.request.get('/api/bots')).status()).toBe(200)

      await card.getByRole('button', { name: text.signOut }).click()
      await card.getByRole('button', { name: text.signOutNow }).click()
      await expect(card.getByText(text.signedOut)).toBeVisible()
      expect((await user.request.get('/api/bots')).status()).toBe(401)
      await noOverflow(page)
      await user.context().close()
    })

    test('has no security card for an admin who may only view', async ({ browser, page }) => {
      await adminOf(page, language, ['users.view'])
      const { page: user, account } = await person(browser, language)

      await page.goto(`/${language}/admin/users`)
      await page.getByLabel(text.searchLabel).fill(account.email)
      await page.getByRole('button', { name: text.search }).click()
      await page.getByRole('link', { name: account.email }).click()

      await expect(page.getByRole('heading', { level: 2, name: account.email })).toBeVisible()
      await expect(page.getByRole('region', { name: text.securityTitle })).toHaveCount(0)
      await user.context().close()
    })

    test('lists a deletion that waits, and cancels it: the account works again', async ({ browser, page }) => {
      await adminOf(page, language, ['users.deletion'])
      const { page: user, account } = await person(browser, language)
      await asksToDelete(user, account)

      await page.goto(`/${language}/admin/deletions`)
      await expect(page.getByRole('heading', { level: 1, name: text.deletionsTitle })).toBeVisible()
      const item = itemOf(page, account)
      await expect(item).toBeVisible()
      await noOverflow(page)
      await item.getByRole('button', { name: text.cancel }).click()
      await noOverflow(page)
      await item.getByRole('button', { name: text.cancelNow }).click()
      await expect(item).toHaveCount(0)

      const back = await user.request.post('/api/session', { data: credentialsOf(account) })
      expect(back.status()).toBe(200)
      expect(((await (await user.request.get('/api/account')).json()) as { eraseAt: string | null }).eraseAt).toBeNull()
      await user.context().close()
    })

    test('erases a deletion that waits now: the person cannot sign in again', async ({ browser, page }) => {
      await adminOf(page, language, ['users.deletion'])
      const { page: user, account } = await person(browser, language)
      await asksToDelete(user, account)

      await page.goto(`/${language}/admin/deletions`)
      const item = itemOf(page, account)
      await item.getByRole('button', { name: text.erase }).click()
      await item.getByRole('button', { name: text.eraseNow }).click()
      await expect(item).toHaveCount(0)

      expect((await user.request.post('/api/session', { data: credentialsOf(account) })).status()).toBe(401)
      await user.context().close()
    })
  })
}
