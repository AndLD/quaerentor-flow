import { expect, type Page, test } from '@playwright/test'
import { acceptTerms, chooseAtGoogle, createAccount, type Language, PASSWORD, uniqueEmail } from './support/account'
import { TEXTS } from './support/texts'

// The sign-in with Google (task 12.12), through the stub of the user pool's own pages and its stub of Google, with the pool's real
// pre-sign-up trigger (apps/api/test/e2e/support/backend.mjs)

const GOOGLE = { uk: 'Продовжити з Google', en: 'Continue with Google' } as const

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

      // The account has not been through the onboarding, which the cabinet's home leads to
      await expect(page).toHaveURL(`/${language}/app/welcome`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.titles.welcome)
      expect(await accountIdOf(page)).toBe(id)
    })

    test('lands in the language of the page the sign-in began on, whatever the language of the account', async ({
      page,
      request
    }) => {
      const other: Language = language === 'uk' ? 'en' : 'uk'
      const account = await createAccount(request, other, { label: 'google-page-language' })
      await request.post('/api/session', { data: { email: account.email, password: account.password } })

      await page.goto(`/${language}/sign-in`)
      await page.getByRole('link', { name: GOOGLE[language] }).click()
      await chooseAtGoogle(page, account.email)
      await chooseAtGoogle(page, account.email)

      await expect(page).toHaveURL(`/${language}/app/welcome`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.titles.welcome)
    })

    test('makes a new user of a Google account from the sign-up page', async ({ page }) => {
      await page.goto(`/${language}/sign-up`)
      await page.getByRole('link', { name: GOOGLE[language] }).click()
      await chooseAtGoogle(page, uniqueEmail('google-new'))
      await acceptTerms(page, language)

      // The account has not been through the onboarding, which the cabinet's home leads to
      await expect(page).toHaveURL(`/${language}/app/welcome`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.titles.welcome)
    })

    test('gives an account of Google alone one card in place of the email and the password, until it adds one', async ({
      page
    }) => {
      const email = uniqueEmail('google-only')
      const { settings, security } = text
      await page.goto(`/${language}/sign-up`)
      await page.getByRole('link', { name: GOOGLE[language] }).click()
      await chooseAtGoogle(page, email)
      await acceptTerms(page, language)
      await expect(page).toHaveURL(`/${language}/app/welcome`)

      await page.goto(`/${language}/app/settings`)
      await page
        .getByRole('region', { name: settings.profile })
        .getByRole('link', { name: settings.securityLink })
        .click()

      await expect(page).toHaveURL(`/${language}/app/settings/security`)
      const only = page.getByRole('region', { name: settings.passwordlessCard })
      await expect(only).toContainText(settings.currentEmail(email))
      await expect(only.getByRole('textbox')).toHaveCount(0)

      const methods = page.getByRole('region', { name: security.methods })
      await methods.getByRole('link', { name: security.confirmGoogle }).click()
      await chooseAtGoogle(page, email)
      await methods.getByLabel(security.newPassword).fill(PASSWORD)
      await methods.getByRole('button', { name: security.addPassword }).click()

      // The page reads the account again: the two forms take the place of the one card
      await expect(page.getByRole('region', { name: settings.emailCard, exact: true })).toBeVisible()
      await expect(page.getByRole('region', { name: settings.passwordCard, exact: true })).toBeVisible()
      await expect(only).toHaveCount(0)

      // The password it now has is changed there as any other
      const password = page.getByRole('region', { name: settings.passwordCard, exact: true })
      await password.getByLabel(settings.currentPassword).fill(PASSWORD)
      await password.getByLabel(settings.newPassword).fill('another long password')
      await password.getByRole('button', { name: settings.changePassword }).click()
      await expect(password.getByRole('status')).toHaveText(settings.saved)
    })
  })
}
