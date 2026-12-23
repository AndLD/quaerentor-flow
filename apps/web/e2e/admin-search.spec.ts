import { randomUUID } from 'node:crypto'
import { expect, type Page, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { makeBot } from './support/bots'
import { expectTable } from './support/table'

// The search in the admin area (task 13.6): an outlet that a user's bot holds, switched off and on, given a feed and having it taken away, and
// a source of a bot switched off from the bot's page, as a new version of the bot's settings.

const TEXT = {
  uk: {
    table: 'Видання бібліотеки',
    columns: ['Видання', 'Стан', 'Використання', 'Стрічка', 'Дії'],
    searchLabel: 'Частина домену',
    search: 'Шукати',
    off: 'Вимкнено',
    on: 'Увімкнено',
    giveFeed: (domain: string) => `Дати стрічку для ${domain}`,
    switchOff: (domain: string) => `Вимкнути ${domain}`,
    switchOn: (domain: string) => `Увімкнути ${domain}`,
    address: 'Адреса стрічки',
    saveFeed: 'Зберегти стрічку',
    removeFeed: (domain: string) => `Забрати стрічку ${domain}`,
    searchFeed: (domain: string) => `Знайти стрічку для ${domain}`,
    removed: 'Забрав адміністратор',
    chosen: 'Обрав адміністратор',
    queued: 'у черзі',
    sourceOn: 'Стрічка Google News: Увімкнено',
    sourceOff: 'Стрічка Google News: Вимкнено',
    switchSourceOff: 'Вимкнути Стрічка Google News',
    notFound: 'Сторінку не знайдено'
  },
  en: {
    table: 'The outlets of the library',
    columns: ['Outlet', 'State', 'Use', 'Feed', 'Actions'],
    searchLabel: 'Part of a domain',
    search: 'Search',
    off: 'Off',
    on: 'On',
    giveFeed: (domain: string) => `Give ${domain} a feed`,
    switchOff: (domain: string) => `Switch off ${domain}`,
    switchOn: (domain: string) => `Switch on ${domain}`,
    address: 'The feed’s address',
    saveFeed: 'Save the feed',
    removeFeed: (domain: string) => `Take the feed of ${domain} away`,
    searchFeed: (domain: string) => `Search the feed of ${domain}`,
    removed: 'Taken away by an admin',
    chosen: 'Chosen by an admin',
    queued: 'is queued',
    sourceOn: 'Google News feed: On',
    sourceOff: 'Google News feed: Off',
    switchSourceOff: 'Switch off Google News feed',
    notFound: 'Page not found'
  }
} as const

/** A person whose bot holds an outlet of a domain of its own, in a browser of their own: the library has the outlet now. */
async function personWithOutlet(
  browser: Parameters<Parameters<typeof test>[2]>[0]['browser'],
  language: Language
): Promise<{ botId: string; domain: string; email: string }> {
  const user = await (await browser.newContext()).newPage()
  const { email } = await signedInAccount(user, language)
  const botId = await makeBot(user, language)
  const domain = `${randomUUID().slice(0, 8)}.example`
  const added = await user.request.post(`/api/bots/${botId}/sources`, {
    data: { kind: 'outlet', address: domain, name: domain, private: false }
  })
  expect(added.ok()).toBe(true)
  return { botId, domain, email }
}

/** The page of the outlets, searched for a domain, so that the one row is the outlet of the spec. */
async function findOutlet(page: Page, language: Language, domain: string): Promise<void> {
  const text = TEXT[language]
  await page.goto(`/${language}/admin/search`)
  await page.getByLabel(text.searchLabel).fill(domain)
  await page.getByRole('button', { name: text.search, exact: true }).click()
  await expect(page.getByRole('rowheader', { name: domain })).toHaveCount(1)
  await expectTable(page, text.table, text.columns)
}

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the search of the admin area in ${language}`, () => {
    test('switches an outlet off and on, and the library keeps the state', async ({ browser, page }) => {
      await adminOf(page, language, ['library.manage', 'outlets.manage'])
      const { domain } = await personWithOutlet(browser, language)

      await findOutlet(page, language, domain)
      await page.getByRole('button', { name: text.switchOff(domain) }).click()
      await expect(page.getByRole('button', { name: text.switchOn(domain) })).toBeVisible()
      await expect(page.getByRole('cell', { name: text.off, exact: true })).toBeVisible()

      // Read again from the API, as another admin would: the outlet is still off
      await findOutlet(page, language, domain)
      await expect(page.getByRole('button', { name: text.switchOn(domain) })).toBeVisible()
      await page.getByRole('button', { name: text.switchOn(domain) }).click()
      await expect(page.getByRole('button', { name: text.switchOff(domain) })).toBeVisible()
    })

    test('gives an outlet a feed, refuses an address that is not HTTPS, takes the feed away and asks for a search', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['library.manage'])
      const { domain } = await personWithOutlet(browser, language)
      await findOutlet(page, language, domain)

      await page.getByRole('button', { name: text.giveFeed(domain) }).click()
      await page.getByLabel(text.address).fill(`http://${domain}/rss`)
      await page.getByRole('button', { name: text.saveFeed }).click()
      await expect(page.locator('p[role="alert"]')).toBeVisible()

      await page.getByLabel(text.address).fill(`https://${domain}/rss`)
      await page.getByRole('button', { name: text.saveFeed }).click()
      await expect(page.getByText(`https://${domain}/rss`)).toBeVisible()
      await expect(page.getByText(new RegExp(text.chosen))).toBeVisible()
      await expect(page.getByRole('button', { name: text.searchFeed(domain) })).toHaveCount(0)

      await page.getByRole('button', { name: text.removeFeed(domain) }).click()
      await expect(page.getByText(text.removed)).toBeVisible()
      await expect(page.getByRole('button', { name: text.removeFeed(domain) })).toHaveCount(0)

      await page.getByRole('button', { name: text.searchFeed(domain) }).click()
      await expect(page.getByRole('status')).toContainText(domain)
    })

    test("switches a source of a bot off from the bot's page, and the owner's bot has a new version", async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['bots.view', 'library.manage'])
      const user = await (await browser.newContext()).newPage()
      await signedInAccount(user, language)
      const botId = await makeBot(user, language)

      await page.goto(`/${language}/admin/bots/${botId}`)
      await expect(page.getByText(text.sourceOn)).toBeVisible()
      await page.getByRole('button', { name: text.switchSourceOff }).click()
      await expect(page.getByText(text.sourceOff)).toBeVisible()

      const bot = (await (await user.request.get(`/api/bots/${botId}`)).json()) as {
        version: number
        configuration: { sources: { sources: { id: string; enabled: boolean }[] } }
      }
      expect(bot.version).toBe(2)
      expect(bot.configuration.sources.sources.find(({ id }) => id === 'google-news')?.enabled).toBe(false)
    })

    test('is closed to an admin who holds neither permission, and shows a viewer of bots the sources and no switch', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['bots.view'])
      await page.goto(`/${language}/admin/search`)
      await expect(page.getByText(text.notFound)).toBeVisible()
      expect((await page.request.post('/api/admin/outlets/search', { data: {} })).status()).toBe(403)

      const user = await (await browser.newContext()).newPage()
      await signedInAccount(user, language)
      const botId = await makeBot(user, language)
      await page.goto(`/${language}/admin/bots/${botId}`)
      await expect(page.getByText(text.sourceOn)).toBeVisible()
      await expect(page.getByRole('button', { name: text.switchSourceOff })).toHaveCount(0)
      expect(
        (await page.request.put(`/api/admin/bots/${botId}/sources/google-news`, { data: { enabled: false } })).status()
      ).toBe(403)
    })
  })
}
