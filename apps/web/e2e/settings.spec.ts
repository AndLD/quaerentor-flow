import { expect, type Locator, type Page, test } from '@playwright/test'
import {
  type Account,
  createAccount,
  type Language,
  PASSWORD,
  signedInAccount,
  STUB_CODE,
  uniqueEmail
} from './support/account'
import { pngOf } from './support/png'
import { TEXTS } from './support/texts'
import { openUserMenu, signOutByMenu } from './support/menu'

const LANGUAGES: readonly Language[] = ['uk', 'en']
const NEW_PASSWORD = 'another long password'
/** From this width the sidebar is shown, and below it is a menu (the shell's own breakpoint). */

// Next.js has an alert of its own, for the announcement of a new page; the page's is the one in its main part
const alertOf = (page: Page): Locator => page.getByRole('main').getByRole('alert')

/** A photo of 80 by 40 pixels: not a square, so that the crop has something to do. */
const PHOTO = { name: 'photo.png', mimeType: 'image/png', buffer: pngOf(80, 40, [200, 80, 40]) }

async function openSettings(page: Page, language: Language): Promise<void> {
  await page.goto(`/${language}/app/settings`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(TEXTS[language].settings.title)
}

async function openSecurity(page: Page, language: Language): Promise<void> {
  await page.goto(`/${language}/app/settings/security`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(TEXTS[language].security.title)
}

async function signOutAndIn(page: Page, language: Language, email: string, password: string): Promise<void> {
  const text = TEXTS[language]
  await signOutByMenu(page, language)
  await expect(page).toHaveURL(`/${language}/sign-in`)
  await page.getByLabel(text.email, { exact: true }).fill(email)
  await page.getByLabel(text.password, { exact: true }).fill(password)
  await page.getByRole('button', { name: text.signIn }).click()
}

for (const language of LANGUAGES) {
  const text = TEXTS[language]
  const settings = text.settings
  const other: Language = language === 'uk' ? 'en' : 'uk'

  test.describe(`the settings page in ${language}`, () => {
    let account: Account

    test.beforeEach(async ({ page }) => {
      account = await signedInAccount(page, language)
    })

    test('is in the person’s menu, and has a card for each thing the person sets', async ({ page }) => {
      await page.goto(`/${language}/app`)
      await openUserMenu(page, language)
      await page.getByRole('menuitem', { name: settings.link }).click()

      await expect(page).toHaveURL(`/${language}/app/settings`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(settings.title)
      for (const card of [settings.profile, settings.preferences]) {
        await expect(page.getByRole('region', { name: card })).toBeVisible()
      }
      await expect(page.getByRole('region', { name: settings.profile }).getByLabel(settings.name)).toHaveAttribute(
        'autocomplete',
        'name'
      )
    })

    test('keeps the name, and clears it with an empty one', async ({ page }) => {
      await openSettings(page, language)
      const card = page.getByRole('region', { name: settings.profile })

      await card.getByLabel(settings.name).fill('  Ann Lee  ')
      await card.getByRole('button', { name: settings.save }).click()
      await expect(card.getByRole('status')).toHaveText(settings.saved)
      await page.reload()
      await expect(card.getByLabel(settings.name)).toHaveValue('Ann Lee')

      await card.getByLabel(settings.name).fill('')
      await card.getByRole('button', { name: settings.save }).click()
      await expect(card.getByRole('status')).toHaveText(settings.saved)
      await page.reload()
      await expect(card.getByLabel(settings.name)).toHaveValue('')
    })

    test('keeps a chosen photo as a square JPEG with nothing of the photo’s own data, shows it after a reload, and removes it', async ({
      page
    }) => {
      await openSettings(page, language)
      const card = page.getByRole('region', { name: settings.profile })
      await expect(card.getByRole('img')).toHaveCount(0)

      const sent = page.waitForRequest(
        (request) => request.url().endsWith('/api/account/avatar') && request.method() === 'PUT'
      )
      await card.getByLabel(settings.choose).setInputFiles(PHOTO)
      const image = Buffer.from(((await (await sent).postDataJSON()) as { image: string }).image, 'base64')

      await expect(card.getByRole('status')).toHaveText(settings.saved)
      expect([...image.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff])
      expect(image.length).toBeLessThan(64 * 1024)
      expect(image.includes('Exif')).toBe(false)
      const photo = card.getByRole('img', { name: settings.photo })
      await expect(photo).toBeVisible()
      const url = (await photo.getAttribute('src')) ?? ''
      expect(url).toMatch(/^\/api\/files\/avatars\/[0-9a-f-]{36}\.jpg$/)
      await expect
        .poll(() => photo.evaluate((element: HTMLImageElement) => [element.naturalWidth, element.naturalHeight]))
        .toEqual([256, 256])

      await page.reload()
      await expect(card.getByRole('img', { name: settings.photo })).toHaveAttribute('src', url)

      await card.getByRole('button', { name: settings.remove }).click()
      await expect(card.getByRole('status')).toHaveText(settings.saved)
      await expect(card.getByRole('img')).toHaveCount(0)
      await expect(card.getByRole('button', { name: settings.remove })).toHaveCount(0)
      expect((await page.request.get(url)).status()).toBe(404)
    })

    test('serves the photo to anyone, with the headers of a picture that never changes', async ({
      page,
      playwright,
      baseURL
    }) => {
      await openSettings(page, language)
      const card = page.getByRole('region', { name: settings.profile })
      await card.getByLabel(settings.choose).setInputFiles(PHOTO)
      await expect(card.getByRole('status')).toHaveText(settings.saved)
      const url = (await card.getByRole('img', { name: settings.photo }).getAttribute('src')) ?? ''

      // A visitor with no cookie
      const visitor = await playwright.request.newContext({ baseURL: baseURL ?? '' })
      const answer = await visitor.get(url)
      expect(answer.status()).toBe(200)
      expect(answer.headers()).toMatchObject({
        'content-type': 'image/jpeg',
        'cache-control': 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'"
      })
      expect([...(await answer.body()).subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff])
      expect((await visitor.get('/api/files/avatars/not-an-avatar.jpg')).status()).toBe(404)
      await visitor.dispose()
    })

    test('tells a file that is not a picture, and keeps nothing of it', async ({ page }) => {
      await openSettings(page, language)
      const card = page.getByRole('region', { name: settings.profile })

      await card
        .getByLabel(settings.choose)
        .setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') })

      await expect(card.getByRole('alert')).toHaveText(settings.notAnImage)
      await expect(card.getByRole('img')).toHaveCount(0)
      await expect(card.getByRole('status')).toHaveCount(0)
    })

    test('shows the email in the profile, with a link to the security page, where the email and the password are changed', async ({
      page
    }) => {
      await openSettings(page, language)
      const profile = page.getByRole('region', { name: settings.profile })
      await expect(profile).toContainText(settings.currentEmail(account.email))
      for (const card of [settings.emailCard, settings.passwordCard]) {
        await expect(page.getByRole('region', { name: card, exact: true })).toHaveCount(0)
      }

      await profile.getByRole('link', { name: settings.securityLink }).click()

      await expect(page).toHaveURL(`/${language}/app/settings/security`)
      for (const card of [settings.emailCard, settings.passwordCard]) {
        await expect(page.getByRole('region', { name: card, exact: true })).toBeVisible()
      }
    })

    test('changes the email with the code the pool sends, shows it in the menu, and signs in with the new one', async ({
      page
    }) => {
      const email = uniqueEmail('changed')
      await openSecurity(page, language)
      const card = page.getByRole('region', { name: settings.emailCard })
      await expect(card).toContainText(settings.currentEmail(account.email))
      await expect(card.getByLabel(settings.newEmail)).toHaveAttribute('autocomplete', 'email')

      await card.getByLabel(settings.newEmail).fill(email)
      await card.getByLabel(settings.emailPassword).fill('not the password')
      await card.getByRole('button', { name: settings.sendCode }).click()
      await expect(card.getByRole('alert')).toContainText(settings.currentPasswordRefused)
      await card.getByLabel(settings.emailPassword).fill(account.password)
      await card.getByRole('button', { name: settings.sendCode }).click()
      await expect(card.getByRole('status')).toContainText(settings.codeSent(email))
      await expect(card.getByLabel(text.code, { exact: true })).toHaveAttribute('autocomplete', 'one-time-code')
      await card.getByLabel(text.code, { exact: true }).fill('000000')
      await card.getByRole('button', { name: settings.confirmEmail }).click()
      await expect(card.getByRole('alert')).toContainText(text.codeRefused)

      await card.getByLabel(text.code, { exact: true }).fill(STUB_CODE)
      await card.getByRole('button', { name: settings.confirmEmail }).click()
      await expect(card.getByRole('status')).toHaveText(settings.saved)
      await expect(card).toContainText(settings.currentEmail(email))
      await openUserMenu(page, language)
      await expect(page.getByRole('menu')).toContainText(email)
      await page.keyboard.press('Escape')

      await signOutAndIn(page, language, email, account.password)
      await expect(page).toHaveURL(`/${language}/app`)
    })

    test('tells an email that another account has', async ({ page, request }) => {
      const taken = (await createAccount(request, language, { label: 'taken' })).email
      await openSecurity(page, language)
      const card = page.getByRole('region', { name: settings.emailCard })

      await card.getByLabel(settings.newEmail).fill(taken)
      await card.getByLabel(settings.emailPassword).fill(PASSWORD)
      await card.getByRole('button', { name: settings.sendCode }).click()

      await expect(card.getByRole('alert')).toContainText(text.emailTaken)
    })

    test('changes the password when the current one is right, and the old one is refused after', async ({ page }) => {
      await openSecurity(page, language)
      const card = page.getByRole('region', { name: settings.passwordCard })
      await expect(card.getByLabel(settings.currentPassword)).toHaveAttribute('autocomplete', 'current-password')
      await expect(card.getByLabel(settings.newPassword)).toHaveAttribute('autocomplete', 'new-password')

      await card.getByLabel(settings.currentPassword).fill('not the password')
      await card.getByLabel(settings.newPassword).fill(NEW_PASSWORD)
      await card.getByRole('button', { name: settings.changePassword }).click()
      await expect(card.getByRole('alert')).toContainText(settings.currentPasswordRefused)

      await card.getByLabel(settings.currentPassword).fill(PASSWORD)
      await card.getByRole('button', { name: settings.changePassword }).click()
      await expect(card.getByRole('status')).toHaveText(settings.saved)
      await expect(card.getByLabel(settings.currentPassword)).toHaveValue('')
      await expect(card.getByLabel(settings.newPassword)).toHaveValue('')

      await signOutAndIn(page, language, account.email, PASSWORD)
      await expect(alertOf(page)).toContainText(text.signInRefused)
      await page.getByLabel(text.password, { exact: true }).fill(NEW_PASSWORD)
      await page.getByRole('button', { name: text.signIn }).click()
      await expect(page).toHaveURL(`/${language}/app`)
    })

    test('goes to the same page in the new language, and the language is the account’s at the next sign-in', async ({
      page
    }) => {
      await openSettings(page, language)
      const card = page.getByRole('region', { name: settings.preferences })

      await card.getByRole('combobox', { name: settings.language }).selectOption(other)
      await card.getByRole('button', { name: settings.save }).click()

      await expect(page).toHaveURL(`/${other}/app/settings`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(TEXTS[other].settings.title)

      await signOutAndIn(page, other, account.email, account.password)
      await expect(page).toHaveURL(`/${other}/app`)
    })

    test('keeps the time zone, which the list shows by Kyiv’s current name and without a name twice', async ({
      page
    }) => {
      await openSettings(page, language)
      const card = page.getByRole('region', { name: settings.preferences })
      const zone = card.getByRole('combobox', { name: settings.timeZone })
      await expect(zone).toHaveValue('Europe/Kyiv')
      const values = await zone
        .locator('option')
        .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value))
      expect(values).toContain('Europe/Kyiv')
      expect(values).not.toContain('Europe/Kiev')
      expect(new Set(values).size).toBe(values.length)
      expect(values).toEqual([...values].sort((first, second) => first.localeCompare(second, 'en')))

      await zone.selectOption('Europe/London')
      await card.getByRole('button', { name: settings.save }).click()
      await expect(card.getByRole('status')).toHaveText(settings.saved)

      await page.reload()
      await expect(zone).toHaveValue('Europe/London')
      await expect(card.getByRole('combobox', { name: settings.language })).toHaveValue(language)
    })

    test('fits the screen with every card', async ({ page }) => {
      await openSettings(page, language)

      // The card of the Telegram chat appears once its own read answers
      await expect(
        page.getByRole('region', { name: language === 'uk' ? 'Чат у Telegram' : 'Telegram chat' })
      ).toBeVisible()
      await expect(page.getByRole('region')).toHaveCount(6)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
    })
  })
}
