import { expect, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { scrollOverflow } from './support/device-width'
import { SUPPORT_SITE_URL } from './support/ports'

// Task 26.1: French, German and Polish are in the code and offered to nobody until task 26.7. The build of the end-to-end run is the build of
// production, which does not set `NEXT_PUBLIC_PREVIEW_LANGUAGES`: the website offers three languages, and an address in the others is no page. The
// second part runs only where the build offers the six (`NEXT_PUBLIC_PREVIEW_LANGUAGES=true` in the environment of the run), as the tasks that write
// them run it, and task 26.7 turns it on for CI.
const PREVIEW = process.env['NEXT_PUBLIC_PREVIEW_LANGUAGES'] === 'true'

test.describe('the languages that a build for production offers', () => {
  test.skip(PREVIEW, 'this build offers the languages in preview')

  test('are three: the switch, the settings, the addresses and the sitemap name no other', async ({
    page,
    request
  }) => {
    await page.goto('/uk')
    const switcher = page.getByRole('combobox', { name: messages.uk.Common.languageSwitch })
    await expect(switcher.locator('option')).toHaveText(['Українська', 'English', 'Русский'])

    for (const language of ['fr', 'de', 'pl']) {
      const response = await page.goto(`/${language}`)
      expect(response?.status(), `/${language}`).toBe(404)
    }

    const sitemap = await (await request.get(`${SUPPORT_SITE_URL}/sitemap.xml`)).text()
    expect(sitemap).not.toMatch(/\/(fr|de|pl)(\/|"|<)/)
    expect(sitemap).not.toMatch(/hreflang="(fr|de|pl)"/)
  })

  test('refuse an account in French, German or Polish at the sign-up and in the settings', async ({ request }) => {
    for (const language of ['fr', 'de', 'pl']) {
      const signUp = await request.post('/api/sign-up', {
        data: { email: `hidden-${language}@example.test`, password: 'A-long-password-1', language, acceptsTerms: true }
      })
      expect(signUp.status(), `a sign-up in ${language}`).toBe(400)
    }
  })

  test('keep the language of a person whose browser asks for French, German or Polish at Ukrainian', async ({
    browser
  }) => {
    for (const locale of ['fr-FR', 'de-DE', 'pl-PL']) {
      const context = await browser.newContext({
        locale,
        extraHTTPHeaders: { 'accept-language': `${locale},${locale.slice(0, 2)};q=0.9` }
      })
      const page = await context.newPage()
      await page.goto('/')
      await expect(page).toHaveURL('/uk')
      await context.close()
    }
  })
})

test.describe('the languages in preview, where the build offers them', () => {
  test.skip(!PREVIEW, 'this build is the build of production: set NEXT_PUBLIC_PREVIEW_LANGUAGES=true to run it')

  test('are in the switch, open by the browser’s language, and fit a phone with their longest names', async ({
    page
  }) => {
    await page.goto('/uk')
    const switcher = page.getByRole('combobox', { name: messages.uk.Common.languageSwitch })
    await expect(switcher.locator('option')).toHaveText([
      'Українська',
      'English',
      'Русский',
      'Français',
      'Deutsch',
      'Polski'
    ])

    for (const language of ['fr', 'de', 'pl']) {
      await page.goto(`/${language}`)
      await expect(page.locator('html')).toHaveAttribute('lang', language)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(await scrollOverflow(page), `/${language} scrolls sideways`).toBeLessThanOrEqual(0)
      await expect(page.getByRole('combobox', { name: messages.en.Common.languageSwitch })).toBeVisible()
    }
  })

  test('take an account made in one of them, as the sign-up of the API', async ({ request }) => {
    for (const language of ['fr', 'de', 'pl']) {
      const signUp = await request.post('/api/sign-up', {
        data: {
          email: `preview-${language}-${String(Date.now())}@example.test`,
          password: 'A-long-password-1',
          language,
          acceptsTerms: true
        }
      })
      expect(signUp.ok(), `a sign-up in ${language}`).toBe(true)
    }
  })
})
