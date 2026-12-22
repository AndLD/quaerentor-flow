import { expect, type Locator, type Page, test } from '@playwright/test'
import {
  acceptTerms,
  chooseAtGoogle,
  type Language,
  PASSWORD,
  signedInAccount,
  signInThroughApi,
  STUB_AUTHENTICATOR_CODE,
  uniqueEmail
} from './support/account'
import { TEXTS } from './support/texts'
import { signOutByMenu } from './support/menu'

// The security page (task 12.17), against the built API and the stub of Cognito with its stub of Google and the pool's real pre-sign-up
// trigger (apps/api/test/e2e/support/backend.mjs)

const GOOGLE = { uk: 'Продовжити з Google', en: 'Continue with Google' } as const

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXTS[language]
  const security = text.security

  const card = (page: Page, name: string): Locator => page.getByRole('region', { name })

  async function openSecurity(page: Page): Promise<void> {
    await page.goto(`/${language}/app/settings/security`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(security.title)
  }

  async function signInWithPassword(page: Page, email: string): Promise<void> {
    await page.getByLabel(text.email, { exact: true }).fill(email)
    await page.getByLabel(text.password, { exact: true }).fill(PASSWORD)
    await page.getByRole('button', { name: text.signIn }).click()
  }

  test.describe(`the security page in ${language}`, () => {
    test('sets an authenticator app up, whose code the next sign-in asks for, and turns it off', async ({ page }) => {
      const { email } = await signedInAccount(page, language)
      await openSecurity(page)
      const app = card(page, security.app)
      await app.getByLabel(security.yourPassword).fill(PASSWORD)
      await app.getByRole('button', { name: security.setUp }).click()
      await expect(app.getByRole('img', { name: security.qr })).toBeVisible()
      await app.getByLabel(security.code).fill(STUB_AUTHENTICATOR_CODE)
      await app.getByRole('button', { name: security.turnOn }).click()
      await expect(app.getByText(security.isOn)).toBeVisible()

      await signOutByMenu(page, language)
      await expect(page).toHaveURL(`/${language}/sign-in`)
      await signInWithPassword(page, email)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(security.enterCode)
      await page.getByLabel(security.code).fill('000000')
      await page.getByRole('button', { name: text.signIn }).click()
      await expect(page.getByRole('main').getByRole('alert')).toContainText(text.codeRefused)
      await page.getByLabel(security.code).fill(STUB_AUTHENTICATOR_CODE)
      await page.getByRole('button', { name: text.signIn }).click()
      await expect(page).toHaveURL(`/${language}/app`)

      await openSecurity(page)
      await app.getByLabel(security.yourPassword).fill(PASSWORD)
      await app.getByRole('button', { name: security.turnOff }).click()
      await expect(app.getByText(security.isOff)).toBeVisible()
    })

    test('adds a password to an account made with Google, unlinks Google, which is refused then, and links it again', async ({
      page
    }) => {
      const email = uniqueEmail('methods')
      await page.goto(`/${language}/sign-in`)
      await page.getByRole('link', { name: GOOGLE[language] }).click()
      await chooseAtGoogle(page, email)
      await acceptTerms(page, language)
      await expect(page).toHaveURL(`/${language}/app/welcome`)

      await openSecurity(page)
      const methods = card(page, security.methods)
      await expect(methods.getByRole('button', { name: security.unlink })).toBeDisabled()
      // The session alone adds none (I-46): the person signs in with the same Google account again first
      await expect(methods.getByLabel(security.newPassword)).toHaveCount(0)
      await methods.getByRole('link', { name: security.confirmGoogle }).click()
      await chooseAtGoogle(page, uniqueEmail('another'))
      await expect(methods.getByRole('alert')).toContainText(security.notConfirmed)
      await methods.getByRole('link', { name: security.confirmGoogle }).click()
      await chooseAtGoogle(page, email)
      await expect(methods.getByRole('status')).toContainText(security.confirmed)
      await methods.getByLabel(security.newPassword).fill(PASSWORD)
      await methods.getByRole('button', { name: security.addPassword }).click()
      await expect(methods.getByRole('status')).toContainText(security.passwordAdded)

      // The password has an identity of its own, which Google joins at its next sign-in: the person links it from here
      await methods.getByRole('link', { name: security.linkGoogle }).click()
      await chooseAtGoogle(page, email)
      await chooseAtGoogle(page, email)
      await expect(methods.getByRole('status')).toContainText(security.linked)
      await methods.getByRole('button', { name: security.unlink }).click()
      await expect(methods.getByRole('status')).toContainText(security.unlinked)

      await signOutByMenu(page, language)
      await expect(page).toHaveURL(`/${language}/sign-in`)
      await page.getByRole('link', { name: GOOGLE[language] }).click()
      await chooseAtGoogle(page, email)
      await expect(page).toHaveURL(new RegExp(`/${language}/sign-in`))
      await expect(page.getByRole('main').getByRole('alert')).toContainText(security.googleOff)
      await signInWithPassword(page, email)
      await expect(page).toHaveURL(`/${language}/app/welcome`)

      await openSecurity(page)
      await methods.getByRole('link', { name: security.linkGoogle }).click()
      await chooseAtGoogle(page, email)
      await expect(methods.getByRole('status')).toContainText(security.linked)
    })

    test('lists the sessions, signs another one out, and then every one', async ({ page, browser, baseURL }) => {
      const account = await signedInAccount(page, language)
      const elsewhere = await browser.newPage({ ...(baseURL !== undefined && { baseURL }) })
      await signInThroughApi(elsewhere, account)
      await openSecurity(page)
      const rows = card(page, security.sessions).getByRole('listitem')
      await expect(rows).toHaveCount(2)
      await expect(rows.filter({ hasText: security.thisDevice })).toHaveCount(1)

      await rows.filter({ hasNotText: security.thisDevice }).getByRole('button', { name: security.endOther }).click()
      await expect(rows).toHaveCount(1)
      expect((await elsewhere.request.get('/api/account')).status()).toBe(401)

      await signInThroughApi(elsewhere, account)
      await card(page, security.sessions).getByRole('button', { name: security.endAll }).click()
      await expect(page).toHaveURL(`/${language}/sign-in`)
      expect((await elsewhere.request.get('/api/account')).status()).toBe(401)
      await elsewhere.close()
    })

    test('keeps the list of the sessions true when the password is changed, which ends the others', async ({
      page,
      browser,
      baseURL
    }) => {
      const account = await signedInAccount(page, language)
      const elsewhere = await browser.newPage({ ...(baseURL !== undefined && { baseURL }) })
      await signInThroughApi(elsewhere, account)
      await openSecurity(page)
      const rows = card(page, security.sessions).getByRole('listitem')
      await expect(rows).toHaveCount(2)

      const password = page.getByRole('region', { name: text.settings.passwordCard, exact: true })
      await password.getByLabel(text.settings.currentPassword).fill(account.password)
      await password.getByLabel(text.settings.newPassword).fill('another long password')
      await password.getByRole('button', { name: text.settings.changePassword }).click()

      await expect(password.getByRole('status')).toHaveText(text.settings.saved)
      await expect(rows).toHaveCount(1)
      expect((await elsewhere.request.get('/api/account')).status()).toBe(401)
      await elsewhere.close()
    })

    test('fits the screen with every card, the QR code too', async ({ page }) => {
      await signedInAccount(page, language)
      await openSecurity(page)
      const app = card(page, security.app)
      await app.getByLabel(security.yourPassword).fill(PASSWORD)
      await app.getByRole('button', { name: security.setUp }).click()
      await expect(app.getByRole('img', { name: security.qr })).toBeVisible()

      await expect(page.getByRole('region')).toHaveCount(5)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
    })
  })
}
