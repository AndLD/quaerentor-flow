import { expect, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { scrollOverflow } from './support/device-width'
import { SUPPORT_SITE_URL } from './support/ports'

// Tasks 26.1 and 26.7: the website offers six languages, in every build. Until 26.7 French, German and Polish were in the code and offered to nobody,
// and this spec held what a build for production did not offer; it now holds what it does, on the desktop and on the phone (the hiding of a language
// that is added later is tried by the unit tests of `languages-offered`).
const NEW_LANGUAGES = ['fr', 'de', 'pl'] as const
const NATIVE_NAMES = ['Українська', 'English', 'Русский', 'Français', 'Deutsch', 'Polski']

test.describe('the languages that a build for production offers', () => {
  test('are six: the switch, the addresses and the sitemap name each of them', async ({ page, request }) => {
    await page.goto('/uk')
    const switcher = page.getByRole('combobox', { name: messages.uk.Common.languageSwitch })
    await expect(switcher.locator('option')).toHaveText(NATIVE_NAMES)

    for (const language of NEW_LANGUAGES) {
      const response = await page.goto(`/${language}`)
      expect(response?.status(), `/${language}`).toBe(200)
      await expect(page.locator('html')).toHaveAttribute('lang', language)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await scrollOverflow(page), `/${language} scrolls sideways`).toBeLessThanOrEqual(0)
      await expect(page.getByRole('combobox', { name: messages[language].Common.languageSwitch })).toBeVisible()
    }

    const sitemap = await (await request.get(`${SUPPORT_SITE_URL}/sitemap.xml`)).text()
    for (const language of NEW_LANGUAGES) {
      expect(sitemap, `the sitemap holds /${language}`).toMatch(new RegExp(`/${language}(/|"|<)`))
      expect(sitemap, `the sitemap names ${language}`).toMatch(new RegExp(`hreflang="${language}"`))
    }
  })

  test('take an account made in each of them, as the sign-up of the API, and refuse a language that the service does not know', async ({
    request
  }) => {
    for (const language of NEW_LANGUAGES) {
      const signUp = await request.post('/api/sign-up', {
        data: {
          email: `offered-${language}-${String(Date.now())}@example.test`,
          password: 'A-long-password-1',
          language,
          acceptsTerms: true
        }
      })
      expect(signUp.ok(), `a sign-up in ${language}`).toBe(true)
    }
    const unknown = await request.post('/api/sign-up', {
      data: { email: 'offered-ja@example.test', password: 'A-long-password-1', language: 'ja', acceptsTerms: true }
    })
    expect(unknown.status()).toBe(400)
  })

  test('open for a person whose browser asks for French, German or Polish in it, and keep Ukrainian for the others', async ({
    browser
  }) => {
    for (const [locale, opened] of [
      ['fr-FR', 'fr'],
      ['de-DE', 'de'],
      ['pl-PL', 'pl'],
      ['ja-JP', 'uk']
    ] as const) {
      const context = await browser.newContext({
        locale,
        extraHTTPHeaders: { 'accept-language': `${locale},${locale.slice(0, 2)};q=0.9` }
      })
      const page = await context.newPage()
      await page.goto('/')
      await expect(page).toHaveURL(`/${opened}`)
      await context.close()
    }
  })

  test('have no page in a language that the service does not know', async ({ page }) => {
    const response = await page.goto('/ja')
    expect(response?.status()).toBe(404)
  })
})
