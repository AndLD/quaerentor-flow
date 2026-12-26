import { expect, type Page, test } from '@playwright/test'
import type { Language } from './support/account'
import { PASSWORD, STUB_CODE } from './support/account'
import { noOverflow } from './support/bots'
import { SUPPORT_SITE_URL, UMAMI_SCRIPT_URL, UMAMI_WEBSITE_ID } from './support/ports'
import { TEXTS } from './support/texts'

// The cookie notice and the measuring of the website (task 14.12, Q22 and Q26). The second web server has Umami's script and site set
// (playwright.config.ts); Umami's own address is answered here, so that nothing leaves the machine: the script is a stub that sends what the
// real one would, to an endpoint that the spec reads. The API's sign-up is answered here as well, since this server has no edge to it.

const ENDPOINT = 'https://analytics.example.test/api/send'
// Like the real script, which sets its tracker only while `window.umami` is empty (a script element with the id "umami" is that property too,
// and kept it from ever being set on production, I-181), and with its own page views off it keeps the address of the page it was loaded on and
// sends that, unless the caller replaces it: a page the visitor reaches without a new load is named by the caller or not at all
const STUB_SCRIPT = `
const tag = document.currentScript
const loadedAt = location.pathname
if (!window.umami) {
  window.umami = {
    track(change) {
      const payload = change({ website: tag.getAttribute('data-website-id'), url: loadedAt, referrer: '' })
      fetch('${ENDPOINT}', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'event', payload }) })
    }
  }
}`

const TERMS_LINK = { uk: 'Умови користування', en: 'Terms of use' } as const satisfies Record<Language, string>

const NOTICE = {
  uk: {
    region: 'Cookie та вимірювання',
    acceptAll: 'Прийняти все',
    essentialOnly: 'Лише необхідні',
    save: 'Зберегти вибір',
    settings: 'Налаштування cookie',
    essential: 'Необхідні',
    analytics: 'Аналітика'
  },
  en: {
    region: 'Cookies and measuring',
    acceptAll: 'Accept all',
    essentialOnly: 'Essential only',
    save: 'Save my choice',
    settings: 'Cookie settings',
    essential: 'Essential',
    analytics: 'Analytics'
  }
} as const satisfies Record<Language, object>

interface Sent {
  readonly website: string
  readonly url: string
  readonly name?: string
}

/** The errors that the page throws and does not catch: measuring must never be one of them. */
function uncaught(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}

/** Answers Umami's address and the API's sign-up, and collects what the page sends to Umami and how often it asked for the script. */
async function watch(page: Page): Promise<{ sent: Sent[]; scripts: () => number }> {
  const sent: Sent[] = []
  let scripts = 0
  await page.route(UMAMI_SCRIPT_URL, async (route) => {
    scripts += 1
    await route.fulfill({ contentType: 'text/javascript', body: STUB_SCRIPT })
  })
  await page.route(ENDPOINT, async (route) => {
    sent.push((route.request().postDataJSON() as { payload: Sent }).payload)
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  })
  await page.route('**/api/sign-up', (route) => route.fulfill({ json: { sent: true } }))
  await page.route('**/api/sign-up/confirm', (route) => route.fulfill({ json: { confirmed: true } }))
  return { sent, scripts: () => scripts }
}

const names = (sent: readonly Sent[]): (string | undefined)[] => sent.map((one) => one.name)

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = NOTICE[language]
  const common = { ...TEXTS[language], termsLink: TERMS_LINK[language] }

  test.describe(`the cookie notice in ${language}`, () => {
    test('asks first, with its categories, and loads nothing until the visitor allows analytics', async ({ page }) => {
      const seen = await watch(page)
      await page.goto(`${SUPPORT_SITE_URL}/${language}`)

      const notice = page.getByRole('region', { name: text.region })
      await expect(notice).toBeVisible()
      await expect(notice.getByRole('checkbox', { name: text.essential })).toBeChecked()
      await expect(notice.getByRole('checkbox', { name: text.essential })).toBeDisabled()
      await expect(notice.getByRole('checkbox', { name: text.analytics })).not.toBeChecked()
      await noOverflow(page)
      await notice.getByRole('button', { name: text.essentialOnly }).click()

      await expect(notice).toBeHidden()
      await page.reload()
      await expect(page.getByRole('contentinfo').getByRole('button', { name: text.settings })).toBeVisible()
      await expect(notice).toBeHidden()
      await page.goto(`${SUPPORT_SITE_URL}/${language}/terms`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(seen.scripts()).toBe(0)
      expect(seen.sent).toEqual([])
    })

    test('measures the page views and the sign-up funnel once analytics is allowed, and keeps the choice', async ({
      page
    }) => {
      const seen = await watch(page)
      const errors = uncaught(page)
      await page.goto(`${SUPPORT_SITE_URL}/${language}`)
      await page.getByRole('region', { name: text.region }).getByRole('button', { name: text.acceptAll }).click()

      await expect.poll(() => seen.sent.map((one) => one.url)).toContain(`/${language}`)
      expect(seen.sent[0]).toMatchObject({ website: UMAMI_WEBSITE_ID, url: `/${language}` })
      // One page view after the yes, and the tracker is the script's, not the script's element (I-181)
      expect(seen.sent.filter((one) => one.url === `/${language}`)).toHaveLength(1)
      expect(await page.evaluate(() => typeof (window as { umami?: { track?: unknown } }).umami?.track)).toBe(
        'function'
      )
      await expect(page.locator('script[data-website-id]')).not.toHaveAttribute('id', 'umami')
      expect(errors).toEqual([])
      await expect(page.locator('script[data-website-id]')).toHaveAttribute('data-auto-track', 'false')

      // A page the visitor reaches with no new load is named by its own address, not by the one the script was loaded on
      await page.getByRole('contentinfo').getByRole('link', { name: common.termsLink }).click()
      await expect.poll(() => seen.sent.map((one) => one.url)).toContain(`/${language}/terms`)

      // The choice is kept: no notice after a reload, and the script is there again
      await page.reload()
      await expect(page.getByRole('region', { name: text.region })).toBeHidden()
      await expect.poll(() => seen.scripts()).toBe(2)

      await page.goto(`${SUPPORT_SITE_URL}/${language}/sign-up`)
      await page.getByLabel(common.email, { exact: true }).fill('funnel@example.com')
      await page.getByLabel(common.password, { exact: true }).fill(PASSWORD)
      await page.getByRole('checkbox', { name: common.terms }).check()
      await page.getByRole('button', { name: common.signUp }).click()
      await expect(page).toHaveURL(`${SUPPORT_SITE_URL}/${language}/confirm-email`)
      await expect.poll(() => names(seen.sent)).toContain('sign-up-submitted')

      await page.getByLabel(common.code, { exact: true }).fill(STUB_CODE)
      await page.getByRole('button', { name: common.confirm, exact: true }).click()
      await expect.poll(() => names(seen.sent)).toContain('email-confirmed')
      // The pages of the funnel are measured as pages too, without their query
      const urls = seen.sent.map((one) => one.url)
      expect(urls).toEqual(expect.arrayContaining([`/${language}/sign-up`, `/${language}/confirm-email`]))
      expect(urls.some((url) => url.includes('?'))).toBe(false)
      expect(errors).toEqual([])
    })

    test('leaves the page working when the script fails to load', async ({ page }) => {
      const seen = await watch(page)
      const errors = uncaught(page)
      await page.unroute(UMAMI_SCRIPT_URL)
      await page.route(UMAMI_SCRIPT_URL, (route) => route.abort())
      await page.goto(`${SUPPORT_SITE_URL}/${language}`)
      await page.getByRole('region', { name: text.region }).getByRole('button', { name: text.acceptAll }).click()
      await expect(page.getByRole('region', { name: text.region })).toBeHidden()

      await page.getByRole('contentinfo').getByRole('link', { name: common.termsLink }).click()
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      expect(seen.sent).toEqual([])
      expect(errors).toEqual([])
    })

    test('stops measuring when the visitor takes the choice back in the footer', async ({ page }) => {
      const seen = await watch(page)
      await page.goto(`${SUPPORT_SITE_URL}/${language}`)
      await page.getByRole('button', { name: text.acceptAll }).click()
      await expect.poll(() => seen.sent.length).toBeGreaterThan(0)

      await page.getByRole('contentinfo').getByRole('button', { name: text.settings }).click()
      const notice = page.getByRole('region', { name: text.region })
      await expect(notice.getByRole('checkbox', { name: text.analytics })).toBeChecked()
      await notice.getByRole('checkbox', { name: text.analytics }).uncheck()
      await notice.getByRole('button', { name: text.save }).click()
      await expect(notice).toBeHidden()
      const before = seen.sent.length

      await page.goto(`${SUPPORT_SITE_URL}/${language}/privacy`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.getByRole('checkbox').count()
      expect(seen.sent).toHaveLength(before)
      expect(seen.scripts()).toBe(1)
    })

    test('is nowhere on a site with no Umami set', async ({ page }) => {
      for (const path of ['', '/terms', '/sign-up']) {
        await page.goto(`/${language}${path}`)
        await expect(page.getByRole('contentinfo')).toBeVisible()
        await expect(page.getByRole('region', { name: text.region })).toHaveCount(0)
        await expect(page.getByRole('button', { name: text.settings })).toHaveCount(0)
      }
    })
  })
}
