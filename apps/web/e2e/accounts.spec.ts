import { expect, type Locator, type Page, test } from '@playwright/test'
import {
  createAccount,
  type Language,
  PASSWORD,
  signedInAccount,
  signInThroughApi,
  STUB_CODE,
  uniqueEmail
} from './support/account'
import { TEXTS } from './support/texts'
import { openUserMenu, signOutByMenu } from './support/menu'
import { scrollOverflow } from './support/device-width'

const LANGUAGES: readonly Language[] = ['uk', 'en']
const NEW_PASSWORD = 'another long password'

// Next.js has an alert of its own, for the announcement of a new page; the page's is the one in its main part
const alertOf = (page: Page): Locator => page.getByRole('main').getByRole('alert')

/** Nothing a person typed is ever in the address. */
function expectNoSecretsInTheAddress(page: Page, ...secrets: string[]): void {
  const address = decodeURIComponent(page.url())
  for (const secret of secrets) expect(address).not.toContain(secret)
}

async function fillSignIn(page: Page, language: Language, email: string, password: string): Promise<void> {
  const text = TEXTS[language]
  await page.getByLabel(text.email, { exact: true }).fill(email)
  await page.getByLabel(text.password, { exact: true }).fill(password)
  await page.getByRole('button', { name: text.signIn }).click()
}

for (const language of LANGUAGES) {
  const text = TEXTS[language]

  test.describe(`the account pages in ${language}`, () => {
    test('make an account, confirm its email, and sign in to the cabinet', async ({ page }) => {
      const email = uniqueEmail('sign-up')
      await page.goto(`/${language}/sign-up`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.titles.signUp)
      await expect(page.getByLabel(text.password, { exact: true })).toHaveAttribute('autocomplete', 'new-password')

      await page.getByLabel(text.email, { exact: true }).fill(email)
      await page.getByLabel(text.password, { exact: true }).fill(PASSWORD)
      await page.getByRole('checkbox', { name: text.terms }).check()
      await page.getByRole('button', { name: text.signUp }).click()

      await expect(page).toHaveURL(`/${language}/confirm-email`)
      await expect(page.getByLabel(text.email, { exact: true })).toHaveValue(email)
      await expect(page.getByLabel(text.code, { exact: true })).toHaveAttribute('autocomplete', 'one-time-code')
      await page.getByLabel(text.code, { exact: true }).fill(STUB_CODE)
      await page.getByRole('button', { name: text.confirm, exact: true }).click()

      await expect(page).toHaveURL(`/${language}/sign-in?notice=confirmed`)
      await expect(page.getByRole('status')).toContainText(text.confirmedNotice)
      await page.getByLabel(text.password, { exact: true }).fill(PASSWORD)
      await page.getByRole('button', { name: text.signIn }).click()

      // A first sign-in is led to the onboarding (task 12.10)
      await expect(page).toHaveURL(`/${language}/app/welcome`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.titles.welcome)
      // The email is in the person's menu, on a phone too
      await openUserMenu(page, language)
      await expect(page.getByRole('menu')).toContainText(email)
      expectNoSecretsInTheAddress(page, email, PASSWORD, STUB_CODE)
    })

    test('refuse a wrong code, send a new one on request, and take the right one', async ({ page }) => {
      const email = uniqueEmail('code')
      await page.goto(`/${language}/sign-up`)
      await page.getByLabel(text.email, { exact: true }).fill(email)
      await page.getByLabel(text.password, { exact: true }).fill(PASSWORD)
      await page.getByRole('checkbox', { name: text.terms }).check()
      await page.getByRole('button', { name: text.signUp }).click()
      await expect(page).toHaveURL(`/${language}/confirm-email`)

      await page.getByLabel(text.code, { exact: true }).fill('000000')
      await page.getByRole('button', { name: text.confirm, exact: true }).click()
      await expect(alertOf(page)).toContainText(text.codeRefused)
      await expect(page).toHaveURL(`/${language}/confirm-email`)

      await page.getByRole('button', { name: text.resend }).click()
      await expect(page.getByRole('status')).toHaveText(text.resent)

      await page.getByLabel(text.code, { exact: true }).fill(STUB_CODE)
      await page.getByRole('button', { name: text.confirm, exact: true }).click()
      await expect(page).toHaveURL(`/${language}/sign-in?notice=confirmed`)
    })

    test('tell that the email is taken', async ({ page, request }) => {
      const taken = await createAccount(request, language, { label: 'taken' })
      await page.goto(`/${language}/sign-up`)
      await page.getByLabel(text.email, { exact: true }).fill(taken.email)
      await page.getByLabel(text.password, { exact: true }).fill(PASSWORD)
      await page.getByRole('checkbox', { name: text.terms }).check()
      await page.getByRole('button', { name: text.signUp }).click()

      await expect(alertOf(page)).toContainText(text.emailTaken)
      await expect(page).toHaveURL(`/${language}/sign-up`)
    })

    test('keep the first password when a sign-up is made again before the code, and say so plainly (I-183)', async ({
      page,
      request
    }) => {
      const first = await createAccount(request, language, { confirmed: false, label: 'twice' })
      await page.goto(`/${language}/sign-up`)
      await page.getByLabel(text.email, { exact: true }).fill(first.email)
      await page.getByLabel(text.password, { exact: true }).fill(NEW_PASSWORD)
      await page.getByRole('checkbox', { name: text.terms }).check()
      await page.getByRole('button', { name: text.signUp }).click()

      // The page tells the person what to do, and leads them to the code with their email at hand
      await expect(alertOf(page)).toContainText(text.emailTaken)
      await page.getByRole('link', { name: text.takenConfirm }).click()
      await expect(page).toHaveURL(`/${language}/confirm-email`)
      await expect(page.getByLabel(text.email, { exact: true })).toHaveValue(first.email)
      await page.getByLabel(text.code, { exact: true }).fill(STUB_CODE)
      await page.getByRole('button', { name: text.confirm, exact: true }).click()
      await expect(page).toHaveURL(`/${language}/sign-in?notice=confirmed`)

      // The password that counts is the first one: the second never took hold
      await fillSignIn(page, language, first.email, NEW_PASSWORD)
      await expect(alertOf(page)).toContainText(text.signInRefused)
      await fillSignIn(page, language, first.email, first.password)
      await expect(page).not.toHaveURL(/sign-in/)
    })

    test('refuse a wrong password, and take a person whose email is not confirmed to confirm it', async ({
      page,
      request
    }) => {
      const person = await createAccount(request, language, { label: 'refused' })
      await page.goto(`/${language}/sign-in`)

      await fillSignIn(page, language, person.email, 'a wrong password')
      await expect(alertOf(page)).toContainText(text.signInRefused)
      await expect(page).toHaveURL(`/${language}/sign-in`)

      const waiting = await createAccount(request, language, { confirmed: false, label: 'waiting' })
      await page.getByLabel(text.email, { exact: true }).fill(waiting.email)
      await page.getByLabel(text.password, { exact: true }).fill(waiting.password)
      await page.getByRole('button', { name: text.signIn }).click()

      await expect(page).toHaveURL(`/${language}/confirm-email`)
      await expect(page.getByLabel(text.email, { exact: true })).toHaveValue(waiting.email)
      await page.getByLabel(text.code, { exact: true }).fill(STUB_CODE)
      await page.getByRole('button', { name: text.confirm, exact: true }).click()
      await expect(page).toHaveURL(`/${language}/sign-in?notice=confirmed`)
    })

    test('end the session when the person signs out, and keep the cabinet closed after it', async ({ page }) => {
      await signedInAccount(page, language)
      await page.goto(`/${language}/app`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.titles.cabinet)

      await signOutByMenu(page, language)

      await expect(page).toHaveURL(`/${language}/sign-in`)
      await page.goto(`/${language}/app`)
      await expect(page).toHaveURL(`/${language}/sign-in?next=%2Fapp`)
      await page.goto(`/${language}/admin`)
      await expect(page).toHaveURL(`/${language}/sign-in?next=%2Fadmin`)
    })

    test('reset a forgotten password with the code, and sign in with the new one only', async ({ page, request }) => {
      const person = await createAccount(request, language, { label: 'forgot' })
      await page.goto(`/${language}/sign-in`)
      await page.getByRole('link', { name: text.forgot }).click()
      await expect(page).toHaveURL(`/${language}/reset-password`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.titles.reset)

      await page.getByLabel(text.email, { exact: true }).fill(person.email)
      await page.getByRole('button', { name: text.sendCode }).click()
      await page.getByLabel(text.code, { exact: true }).fill('000000')
      await page.getByLabel(text.password, { exact: true }).fill(NEW_PASSWORD)
      await page.getByRole('button', { name: text.change }).click()
      await expect(alertOf(page)).toContainText(text.codeRefused)

      await page.getByLabel(text.code, { exact: true }).fill(STUB_CODE)
      await page.getByRole('button', { name: text.change }).click()
      await expect(page).toHaveURL(`/${language}/sign-in?notice=password-changed`)
      await expect(page.getByRole('status')).toContainText(text.changedNotice)
      expectNoSecretsInTheAddress(page, person.email, NEW_PASSWORD, STUB_CODE)

      await page.getByLabel(text.password, { exact: true }).fill(PASSWORD)
      await page.getByRole('button', { name: text.signIn }).click()
      await expect(alertOf(page)).toContainText(text.signInRefused)
      await page.getByLabel(text.password, { exact: true }).fill(NEW_PASSWORD)
      await page.getByRole('button', { name: text.signIn }).click()
      await expect(page).toHaveURL(`/${language}/app/welcome`)
    })

    test('send a visitor to the sign-in page and bring them back to the area they asked for', async ({
      page,
      request
    }) => {
      const person = await createAccount(request, language, { label: 'next' })

      await page.goto(`/${language}/app/settings`)
      await expect(page).toHaveURL(`/${language}/sign-in?next=%2Fapp%2Fsettings`)
      await fillSignIn(page, language, person.email, person.password)

      await expect(page).toHaveURL(`/${language}/app/settings`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.settings.title)
    })

    test('ignore a next that is not a path of the site', async ({ page, request }) => {
      const person = await createAccount(request, language, { label: 'foreign' })

      for (const foreign of ['//evil.example.com/app', 'https://evil.example.com/app', '/\\evil.example.com']) {
        await page.goto(`/${language}/sign-in?next=${encodeURIComponent(foreign)}`)
        await fillSignIn(page, language, person.email, person.password)

        await expect(page).toHaveURL(`/${language}/app/welcome`)
        await page.context().clearCookies()
      }
    })

    test('send a signed-in person from the sign-in and the sign-up to the cabinet, in the language of the page and not of their account', async ({
      page
    }) => {
      const other: Language = language === 'uk' ? 'en' : 'uk'
      await signedInAccount(page, other)

      for (const pageLanguage of [language, 'ru']) {
        await page.goto(`/${pageLanguage}/sign-in`)
        await expect(page).toHaveURL(`/${pageLanguage}/app`)
        await page.goto(`/${pageLanguage}/sign-up`)
        await expect(page).toHaveURL(`/${pageLanguage}/app`)
      }
    })

    test('go to the cabinet in the language of the page the person signed in on, whatever the language of the account', async ({
      page,
      request
    }) => {
      const other: Language = language === 'uk' ? 'en' : 'uk'
      const person = await createAccount(request, other, { label: 'language' })
      await page.goto(`/${language}/sign-in`)

      await fillSignIn(page, language, person.email, person.password)

      // The account's first sign-in: the home page leads it to the onboarding (task 12.10); its language stays as it was saved (I-220)
      await expect(page).toHaveURL(`/${language}/app/welcome`)
    })

    test('send a cookie that the API no longer knows to the sign-in page, and show the page, not a loop', async ({
      page,
      context,
      baseURL
    }) => {
      await context.addCookies([{ name: 'session', value: 'a-stale-secret', url: baseURL ?? '', httpOnly: true }])

      await page.goto(`/${language}/app`)
      await expect(page).toHaveURL(`/${language}/sign-in?next=%2Fapp`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.titles.signIn)
    })

    for (const path of ['sign-in', 'sign-up', 'confirm-email', 'reset-password']) {
      test(`fit the screen: ${path} has no sideways scroll`, async ({ page }) => {
        await page.goto(`/${language}/${path}`)

        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        const overflow = await scrollOverflow(page)
        expect(overflow).toBeLessThanOrEqual(0)
      })
    }

    test('fit the screen in the cabinet, with a long email in its header', async ({ page, request }) => {
      const person = await createAccount(request, language, { label: 'a-very-long-label-for-an-email-address' })
      await signInThroughApi(page, person)

      await page.goto(`/${language}/app`)

      await openUserMenu(page, language)
      await expect(page.getByRole('menu')).toContainText(person.email)
      await expect(page.getByRole('menuitem', { name: text.signOut })).toBeVisible()
      const overflow = await scrollOverflow(page)
      expect(overflow).toBeLessThanOrEqual(0)
    })
  })
}
