import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { type AccountLanguage, signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'
import { SUPPORT_SITE_URL, UMAMI_SCRIPT_URL } from './support/ports'
import { cancelReaderLink, makeReaderLink, telegramAddressOf } from './support/readers'
import { messages } from '../src/i18n/messages'

// The page of an invitation (task 27.5): what a person with no account sees when they open the link they were sent, on a phone and on a computer,
// in each language of the website, in a browser of another language. Telegram itself is answered here, so that nothing leaves the machine.

const LANGUAGES: readonly AccountLanguage[] = ['uk', 'en', 'ru', 'fr', 'de', 'pl']
/** A browser of another language than the link's, which the page must not follow. */
const BROWSER_OF: Readonly<Record<AccountLanguage, string>> = {
  uk: 'de-DE',
  en: 'fr-FR',
  ru: 'pl-PL',
  fr: 'en-GB',
  de: 'uk-UA',
  pl: 'en-US'
}
/** A language of an address that is not the link's. */
const ADDRESS_OF: Readonly<Record<AccountLanguage, AccountLanguage>> = {
  uk: 'en',
  en: 'uk',
  ru: 'de',
  fr: 'pl',
  de: 'fr',
  pl: 'ru'
}
/** The width above which the page is on a computer: the phone is 360. */
const COMPUTER_WIDTH = 1000
const TELEGRAM = 'https://t.me/**'
const MINIMAL_PAGE = '<!doctype html><title>Telegram</title><p>Telegram'

/** Telegram is not reached; the page that opens is a stub, and what was asked of it is kept. */
async function answerTelegram(page: Page, how: 'opens' | 'refuses'): Promise<string[]> {
  const asked: string[] = []
  await page.route(TELEGRAM, async (route) => {
    asked.push(route.request().url())
    // A navigation that is answered with "no content" leaves the page where it is, as a browser does that is asked to open an app and does not: an aborted one would show its error page
    if (how === 'refuses') await route.fulfill({ status: 204 })
    else await route.fulfill({ status: 200, contentType: 'text/html', body: MINIMAL_PAGE })
  })
  return asked
}

/**
 * Opens the page and waits for its document, not for its load: the page opens Telegram by itself as soon as it is shown, which a browser that is
 * asked for an app and does not open it leaves unanswered, and the page's load is then never reported (the stub's answer of "no content").
 */
const visit = (page: Page, address: string): Promise<unknown> => page.goto(address, { waitUntil: 'domcontentloaded' })

/**
 * Waits until the page's own opening of Telegram was answered: it comes when the page has its script, and a visit that is made before it is aborted by it
 * (`net::ERR_ABORTED`), as a reload is (I-250).
 */
const opened = async (asked: string[], times = 1): Promise<void> => {
  await expect.poll(() => asked.length).toBe(times)
}

const mainOf = (page: Page): Promise<string> => page.getByRole('main').innerHTML()

for (const language of LANGUAGES) {
  test.describe(`the page of a link in ${language}, opened by a browser of another language`, () => {
    test.use({ locale: BROWSER_OF[language] })
    const t = messages[language]

    test('shows the logo, the one line, one large button and the small link, and nothing else', async ({ page }) => {
      const code = await makeReaderLink(page, language)
      const asked = await answerTelegram(page, 'refuses')

      // The address has another language, and the page goes to the link's own
      await visit(page, `/${ADDRESS_OF[language]}/invite/${code}`)

      await expect(page).toHaveURL(new RegExp(`/${language}/invite/`, 'u'))
      await expect(page.locator('html')).toHaveAttribute('lang', language)
      await expect(page.getByRole('img', { name: t.Common.appName })).toBeVisible()
      await expect(page.getByText(t.Invite.service)).toBeVisible()
      const button = page.getByRole('link', { name: t.Invite.open })
      await expect(button).toHaveAttribute('href', telegramAddressOf(code))
      await expect(page.getByRole('link', { name: t.Legal.links.privacy })).toHaveAttribute(
        'href',
        `/${language}/privacy`
      )
      await expect(page.getByRole('link')).toHaveCount(2)
      await expect(page.getByRole('button')).toHaveCount(0)
      await expect(page.getByRole('banner')).toHaveCount(0)
      await expect(page.getByRole('contentinfo')).toHaveCount(0)
      await expect(page.getByRole('region')).toHaveCount(0)
      await expect(page.getByRole('combobox')).toHaveCount(0)
      // The page's own opening of Telegram comes when the page has its script, which is after everything above is there: it is asked for, and not looked at
      await expect.poll(() => asked.length).toBeGreaterThan(0)
    })

    test('is large to read and press, and does not scroll sideways', async ({ page }) => {
      const code = await makeReaderLink(page, language)
      await answerTelegram(page, 'refuses')
      await visit(page, `/${language}/invite/${code}`)

      const button = page.getByRole('link', { name: t.Invite.open })
      await expect(button).toBeVisible()
      const box = await button.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(56)
      expect(await button.evaluate((element) => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(
        24
      )
      expect(
        await page.getByText(t.Invite.service).evaluate((element) => parseFloat(getComputedStyle(element).fontSize))
      ).toBeGreaterThanOrEqual(24)
      await noOverflow(page)
    })

    test('has the QR code on a computer and none on a phone', async ({ page }) => {
      const code = await makeReaderLink(page, language)
      await answerTelegram(page, 'refuses')
      await visit(page, `/${language}/invite/${code}`)

      const qr = page.getByRole('img', { name: t.Invite.qr })
      if ((page.viewportSize()?.width ?? 0) >= COMPUTER_WIDTH) await expect(qr).toBeVisible()
      else await expect(qr).toBeHidden()
    })

    test('saves no choice of language, and sets no cookie', async ({ page, context }) => {
      const code = await makeReaderLink(page, language)
      const asked = await answerTelegram(page, 'refuses')
      await context.clearCookies()
      await visit(page, `/${ADDRESS_OF[language]}/invite/${code}`)
      await expect(page.getByText(t.Invite.service)).toBeVisible()
      await opened(asked)
      expect(await context.cookies()).toEqual([])

      // A choice that the person made on the website before stays as it was
      await context.addCookies([{ name: 'NEXT_LOCALE', value: ADDRESS_OF[language], url: page.url() }])
      await visit(page, `/${language}/invite/${code}`)
      await expect(page.getByText(t.Invite.service)).toBeVisible()
      expect((await context.cookies()).find(({ name }) => name === 'NEXT_LOCALE')?.value).toBe(ADDRESS_OF[language])
    })
  })
}

test.describe('Telegram opened by itself', () => {
  test('opens once for a visit, and not again when the person comes back to the page', async ({ page }) => {
    const code = await makeReaderLink(page, 'en')
    const asked = await answerTelegram(page, 'opens')

    await visit(page, `/en/invite/${code}`)
    await expect(page).toHaveURL(telegramAddressOf(code))
    expect(asked).toEqual([telegramAddressOf(code)])

    // Back to the page by the link again, as a person does who came back from Telegram to where they found it (the browser may or may not
    // keep the page in its history, since a page that leaves before it has loaded is replaced by where it went), and then by a reload
    await visit(page, `/en/invite/${code}`)
    await expect(page.getByRole('link', { name: messages.en.Invite.open })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('link', { name: messages.en.Invite.open })).toBeVisible()
    await page.waitForTimeout(700)
    expect(asked).toHaveLength(1)
    await expect(page).toHaveURL(new RegExp(`/en/invite/${code}$`, 'u'))
  })

  test('leaves the page with its button where the browser refuses it', async ({ page }) => {
    const code = await makeReaderLink(page, 'uk')
    const asked = await answerTelegram(page, 'refuses')

    await visit(page, `/uk/invite/${code}`)
    await expect.poll(() => asked.length).toBe(1)

    await expect(page).toHaveURL(new RegExp(`/uk/invite/${code}$`, 'u'))
    const button = page.getByRole('link', { name: messages.uk.Invite.open })
    await expect(button).toBeVisible()
    await button.click()
    await expect.poll(() => asked.length).toBe(2)
    expect(asked[1]).toBe(telegramAddressOf(code))
  })

  test('has the button in the page the server sends, before any script ran, and no footer', async ({ page }) => {
    const code = await makeReaderLink(page, 'en')

    const html = await (await page.request.get(`/en/invite/${code}`)).text()

    expect(html).toContain(`href="${telegramAddressOf(code)}"`)
    expect(html).not.toContain('<footer')
    expect(html).toContain('noindex')
    expect(html).toContain('name="referrer" content="no-referrer"')
  })
})

test.describe('a link that does not work', () => {
  test('shows the same one line for a cancelled and for an unknown link, and opens nothing', async ({ page }) => {
    const cancelled = await makeReaderLink(page, 'de')
    await cancelReaderLink(page, cancelled)
    const unknown = 'B'.repeat(43)
    const asked = await answerTelegram(page, 'opens')

    await visit(page, `/uk/invite/${cancelled}`)
    await expect(page.getByText(messages.uk.Invite.gone)).toBeVisible()
    const fromCancelled = await mainOf(page)
    await visit(page, `/uk/invite/${unknown}`)
    await expect(page.getByText(messages.uk.Invite.gone)).toBeVisible()

    expect(await mainOf(page)).toBe(fromCancelled)
    await expect(page.getByRole('link')).toHaveCount(0)
    await expect(page.getByRole('button')).toHaveCount(0)
    await visit(page, '/en/invite/short')
    await expect(page.getByText(messages.en.Invite.gone)).toBeVisible()
    await page.waitForTimeout(500)
    expect(asked).toEqual([])
  })

  test('is the line of the address’s language, which is all it has, and saves no choice', async ({ page, context }) => {
    for (const language of LANGUAGES) {
      await visit(page, `/${language}/invite/${'C'.repeat(43)}`)
      await expect(page.getByText(messages[language].Invite.gone)).toBeVisible()
    }
    await noOverflow(page)
    expect((await context.cookies()).map(({ name }) => name)).not.toContain('NEXT_LOCALE')
  })

  test('stops working when an admin cancels the link, though it worked before', async ({ page }) => {
    const code = await makeReaderLink(page, 'en')
    const asked = await answerTelegram(page, 'refuses')
    await visit(page, `/en/invite/${code}`)
    await expect(page.getByRole('link', { name: messages.en.Invite.open })).toBeVisible()
    // The page's own opening of Telegram is answered before anything else is done with it: a reload that meets it half way is aborted
    await expect.poll(() => asked.length).toBe(1)

    await cancelReaderLink(page, code)
    await visit(page, `/en/invite/${code}`)

    await expect(page.getByText(messages.en.Invite.gone)).toBeVisible()
    await expect(page.getByRole('link')).toHaveCount(0)
  })
})

test.describe('the page of a link for a bot', () => {
  test('names the bot, in a line that stays readable with a very long name', async ({ page, context }) => {
    await signedInAccount(page, 'en')
    const name = 'Energy, power and gas market news from the whole continent, every morning at eight o’clock, short'
    const bot = await makeBot(page, 'en', name)
    const code = await makeReaderLink(page, 'en', bot)
    await context.clearCookies()
    await answerTelegram(page, 'refuses')

    await visit(page, `/en/invite/${code}`)

    await expect(page.getByText(messages.en.Invite.bot.replace('{name}', name))).toBeVisible()
    await noOverflow(page)
    const line = page.getByText(name)
    expect(await line.evaluate((element) => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(24)
  })
})

test.describe('the page is no business of the search engines and of the analytics', () => {
  test('is kept out of robots.txt, and without its notice, its footer and its measuring where the website has them', async ({
    page,
    context
  }) => {
    const code = await makeReaderLink(page, 'en')
    const asked = await answerTelegram(page, 'refuses')
    const measuring: string[] = []
    await page.route(UMAMI_SCRIPT_URL, async (route) => {
      measuring.push(route.request().url())
      await route.fulfill({ status: 200, contentType: 'text/javascript', body: '' })
    })
    expect(await (await page.request.get(`${SUPPORT_SITE_URL}/robots.txt`)).text()).toContain('Disallow: /en/invite')
    // The visitor has allowed the analytics before, on the site's own pages
    const consent = encodeURIComponent(JSON.stringify({ v: 1, analytics: true }))
    await context.addCookies([{ name: 'consent', value: consent, url: SUPPORT_SITE_URL }])

    await visit(page, `${SUPPORT_SITE_URL}/en/invite/${code}`)
    await expect(page.getByRole('link', { name: messages.en.Invite.open })).toBeVisible()
    await opened(asked)
    await page.waitForTimeout(700)

    await expect(page.getByRole('region')).toHaveCount(0)
    await expect(page.getByRole('contentinfo')).toHaveCount(0)
    await expect(page.getByRole('button')).toHaveCount(0)
    expect(measuring).toEqual([])

    // The same visitor's other pages are measured, so that the silence here is the page's
    await visit(page, `${SUPPORT_SITE_URL}/en/plans`)
    await expect.poll(() => measuring.length).toBeGreaterThan(0)
  })
})

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`the ${scheme} theme`, () => {
    test.use({ colorScheme: scheme })

    for (const language of ['uk', 'en'] as const) {
      test(`has no text that is hard to read, in ${language}`, async ({ page }) => {
        const code = await makeReaderLink(page, language)
        const asked = await answerTelegram(page, 'refuses')
        for (const path of [`/${language}/invite/${code}`, `/${language}/invite/${'D'.repeat(43)}`]) {
          await visit(page, path)
          await expect(page.getByRole('main')).toBeVisible()
          // The page of a working link opens Telegram by itself, which a visit made before that is done would abort
          if (path.endsWith(code)) await opened(asked)
          const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast', 'target-size']).analyze()
          expect(violations.flatMap(({ nodes }) => nodes.map(({ target }) => target.join(' ')))).toEqual([])
        }
      })
    }
  })
}
