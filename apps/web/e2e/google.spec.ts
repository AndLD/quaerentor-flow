import { expect, type Page, test } from '@playwright/test'
import { createAccount, type Language, uniqueEmail } from './support/account'
import { TEXTS } from './support/texts'

// The sign-in with Google (task 12.12), through the stub of the user pool's own pages and its stub of Google, with the pool's real
// pre-sign-up trigger (apps/api/test/e2e/support/backend.mjs)

const GOOGLE = { uk: 'Продовжити з Google', en: 'Continue with Google' } as const

/** At the stub of Google: the person picks the account of this email. */
async function chooseAtGoogle(page: Page, email: string): Promise<void> {
  await expect(page).toHaveTitle('Google (stub)')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
}

async function accountIdOf(page: Page): Promise<string> {
  const response = await page.request.get('/api/account')
  expect(response.status()).toBe(200)
  return ((await response.json()) as { id: string }).id
}

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXTS[language]

  test.describe(`the sign-in with Google in ${language}`, () => {
    test('signs a password account in with Google of the same email, as the same user, in its cabinet', async ({
      page,
      request
    }) => {
      const account = await createAccount(request, language, { label: 'google-linked' })
      const byPassword = await request.post('/api/session', {
        data: { email: account.email, password: account.password }
      })
      const { id } = (await byPassword.json()) as { id: string }

      await page.goto(`/${language}/sign-in`)
      await page.getByRole('link', { name: GOOGLE[language] }).click()
      await chooseAtGoogle(page, account.email)
      // The pool ends the first sign-in of an account it has just linked; the API begins it again, and the person chooses again
      await chooseAtGoogle(page, account.email)

      await expect(page).toHaveURL(`/${language}/app`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.titles.cabinet)
      expect(await accountIdOf(page)).toBe(id)
    })

    test('makes a new user of a Google account from the sign-up page', async ({ page }) => {
      await page.goto(`/${language}/sign-up`)
      await page.getByRole('link', { name: GOOGLE[language] }).click()
      await chooseAtGoogle(page, uniqueEmail('google-new'))

      await expect(page).toHaveURL(`/${language}/app`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.titles.cabinet)
    })
  })
}
