import { randomUUID } from 'node:crypto'
import { type Browser, expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, createAccount, signInThroughApi } from './support/account'
import { adminOf } from './support/admin'
import { type LibraryEntry, makeBot, publishInLibrary, withLiveChannels } from './support/bots'
import { fitsDevice } from './support/device-width'
import { emptyListsInPage, fillListInPage } from './support/landing-lists'
import { picture } from './support/pictures'
import { expectUsableOnPhone, PHONE_WIDTH } from './support/phone'

// The page of the bots library (task 25.3), at the phone's width and on the desktop, in the three languages. Whether the page is visible is the
// service's one state, which every spec that opens a header or the landing page reads, so this spec runs by itself, after the others
// (playwright.config.ts), and leaves the page hidden as it found it. Every bot is named with the token of this run, so that the bots of other runs
// and other languages are never counted.

const RUN = randomUUID().slice(0, 6)
const LANGUAGES = ['uk', 'en', 'ru'] as const satisfies readonly AccountLanguage[]

/** The three bots that a visitor finds, as the people who made them published them, and one that nobody published. */
const botsOf = (token: string): Record<'news' | 'sport' | 'money' | 'private', LibraryEntry & { name: string }> => ({
  news: {
    name: `News of Kyiv ${token}`,
    tags: [`news-${token}`, `kyiv-${token}`],
    language: 'uk',
    description: `Every morning the news of the capital ${token}`
  },
  sport: {
    name: `Sport ${token}`,
    tags: [`news-${token}`, `sport-${token}`],
    language: 'en',
    description: `Results of the day ${token}`
  },
  money: { name: `Prices ${token}`, tags: [`money-${token}`], language: 'en' },
  private: { name: `Private ${token}` }
})

/** A person who made a bot and shows it in the library (unless the spec says it keeps it), in a browser of their own; the bot's id. */
async function publisher(
  browser: Browser,
  language: AccountLanguage,
  entry: LibraryEntry & { name: string; feeds?: readonly string[] },
  publish = true
): Promise<string> {
  const context = await browser.newContext()
  const page = await context.newPage()
  const account = await createAccount(page.request, language, { label: 'maker' })
  await signInThroughApi(page, account)
  const id = await makeBot(page, language, entry.name)
  for (const address of entry.feeds ?? []) {
    const added = await page.request.post(`/api/bots/${id}/sources`, {
      data: { kind: 'feed', address, name: address, private: false }
    })
    expect(added.ok(), `the source ${address} is added`).toBe(true)
  }
  if (publish) await publishInLibrary(page, id, entry)
  await context.close()
  return id
}

const visitor = async (browser: Browser): Promise<Page> => (await browser.newContext()).newPage()

const cardsOf = (page: Page): ReturnType<Page['getByTestId']> => page.getByTestId('bot-card')
const linkOf = (page: Page): ReturnType<Page['getByTestId']> => page.getByTestId('library-link')

/** The width from which a header has room for words beside its icons (Tailwind's `sm`), and from which the library's filters are a sidebar (`lg`). */
const SM = 640
const LG = 1024
/** The width from which the website's header has its navigation in the middle (Tailwind's `lg`); below it, one menu. */
const NAV = 1024
const widthOf = (page: Page): number => page.viewportSize()?.width ?? 0

/** The link to the library says its name beside its icon from `sm` up, and is the icon alone on a phone, where its name is for a screen reader and a tip. */
async function expectLinkName(page: Page, name: string): Promise<void> {
  const link = linkOf(page)
  await expect(link).toHaveAttribute('aria-label', name)
  await expect(link).toHaveAttribute('title', name)
  await expect(link).toHaveText(widthOf(page) < SM ? '' : name, { useInnerText: true })
}

/** The entry of the library in the website's navigation: a link in the header from `lg` up, an item of the menu that the phone's button opens below it. */
async function expectNavigationLink(page: Page, language: (typeof LANGUAGES)[number], address: string): Promise<void> {
  const words = messages[language]
  if (widthOf(page) >= NAV) {
    const nav = page.getByRole('banner').getByRole('navigation', { name: words.Site.nav.label })
    await expect(nav.getByRole('link', { name: words.BotsLibrary.link })).toHaveAttribute('href', address)
    return
  }
  const menu = page.getByRole('banner').getByRole('button', { name: words.Site.nav.menu })
  await menu.click()
  await expect(page.getByRole('menuitem', { name: words.BotsLibrary.link })).toHaveAttribute('href', address)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
}

/**
 * The filters of the page (I-215): the sidebar from `lg` up, else the one line "Filters", which is folded at first and which this opens. Taken again
 * before each choice, since how it was left is part of what is tried: a choice does not fold what the visitor opened.
 */
async function filtersOf(page: Page): Promise<ReturnType<Page['getByTestId']>> {
  if (widthOf(page) >= LG) return page.getByTestId('library-filters')
  const folded = page.getByTestId('library-filters-folded')
  if (!(await folded.evaluate((details) => (details as HTMLDetailsElement).open)))
    await folded.locator('summary').click()
  return folded
}

/** Where the page stands: no sideways scroll, and on a phone everything is large enough to press and nothing lies under another. */
async function expectFits(page: Page, where: string): Promise<void> {
  expect(await fitsDevice(page), `${where} fits the screen`).toBe(true)
  if ((page.viewportSize()?.width ?? 0) <= PHONE_WIDTH + 25) await expectUsableOnPhone(page, where)
}

test.describe.configure({ mode: 'serial' })

for (const language of LANGUAGES) {
  const text = messages[language].BotsLibrary
  const address = `/${language}/bots-library`
  // The token of this run and this language: the bots of the other languages and of other runs share nothing with it
  const token = `${RUN}-${language}`
  const bots = botsOf(token)
  const ids = {} as Record<keyof typeof bots, string>

  test.describe(`the bots library in ${language}`, () => {
    test('is hidden by default: not found for a visitor, with no link in any header, on the landing page or in what the API says', async ({
      browser
    }) => {
      const page = await visitor(browser)

      const answer = await page.goto(address)
      expect(answer?.status()).toBe(404)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(messages[language].NotFound.title)
      await expect(page.getByText(text.title)).toHaveCount(0)
      for (const path of [`/${language}`, `/${language}/sign-in`, `/${language}/plans`]) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(linkOf(page)).toHaveCount(0)
        await expect(page.locator(`a[href$="/bots-library"]`)).toHaveCount(0)
      }
      const content = (await (await page.request.get('/api/site/content')).json()) as { entries: { key: string }[] }
      expect(content.entries.map(({ key }) => key)).not.toContain('bots-library')
    })

    test('is shown to everyone once an admin makes it visible, with its link in every header and on the landing page', async ({
      browser,
      page
    }) => {
      ids.news = await publisher(browser, language, bots.news)
      ids.sport = await publisher(browser, language, bots.sport)
      ids.money = await publisher(browser, language, bots.money)
      ids.private = await publisher(browser, language, bots.private, false)

      await adminOf(page, language === 'ru' ? 'en' : language, ['content.visibility', 'content.preview'])
      expect((await page.request.put('/api/admin/content/bots-library', { data: { visible: true } })).ok()).toBe(true)

      const guest = await visitor(browser)
      expect((await guest.goto(address))?.status()).toBe(200)
      await expect(guest.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await expect(guest.getByTestId('hidden-content-notice')).toHaveCount(0)
      await expect(guest.locator('meta[name="robots"]')).toHaveCount(0)
      await expectFits(guest, address)

      // The link of each header: the icon to the left of the language picker on the account pages, named for a screen reader and as a tip
      for (const path of [`/${language}/sign-in`]) {
        await guest.goto(path)
        const link = linkOf(guest)
        await expect(link).toHaveAttribute('href', address)
        await expectLinkName(guest, text.link)
        await expectFits(guest, path)
      }
      // and an entry of the navigation of the website's header (I-226): in its middle from a tablet's width, in the phone's menu below it
      for (const path of [`/${language}`, `/${language}/plans`]) {
        await guest.goto(path)
        await expectNavigationLink(guest, language, address)
        await expectFits(guest, path)
      }
      await guest.goto(`/${language}`)
      await expect(
        guest
          .getByRole('region', { name: messages[language].Landing.more.title })
          .getByRole('link', { name: messages[language].Landing.more.library.title })
      ).toHaveAttribute('href', address)
    })

    test('folds the filters into one line on a phone, which opens the same choices and stays open after a choice (I-215)', async ({
      browser
    }) => {
      const page = await (await browser.newContext({ viewport: { width: 360, height: 800 } })).newPage()

      await page.goto(`${address}?q=${token}`)
      const folded = page.getByTestId('library-filters-folded')
      await expect(folded).toBeVisible()
      await expect(page.getByTestId('library-filters')).toBeHidden()
      await expect(folded).not.toHaveJSProperty('open', true)
      await expect(cardsOf(page)).toHaveCount(3)
      await expectFits(page, `${address}?q=${token}`)

      await folded.locator('summary').click()
      await expect(folded).toHaveJSProperty('open', true)
      await folded.getByRole('link', { name: new RegExp(`^news-${token}`) }).click()
      await expect(page).toHaveURL(new RegExp(`tag=news-${token}`))
      await expect(cardsOf(page)).toHaveCount(2)
      // What the visitor opened stays open, and the line says how many choices are made
      await expect(folded).toHaveJSProperty('open', true)
      await expect(folded.locator('summary')).toContainText('1')
      await expectFits(page, `${address}?q=${token}&tag=news-${token}`)
    })

    test('shows a bot’s first three sources and the rest behind "+ N", which rolls the list down and up again, with the rest in the page with no script (I-215)', async ({
      browser
    }) => {
      const fewer = messages[language].PublicBot.settings.sourcesFewer
      const feeds = [1, 2, 3, 4, 5].map((n) => `https://folded-${String(n)}-${RUN}${language}.example/rss`)
      const id = await publisher(browser, language, { name: `Folded sources ${RUN}${language}`, feeds })
      const page = await visitor(browser)

      await page.goto(`${address}/${id}`)
      const sources = page.getByTestId('public-sources')
      const toggle = page.getByTestId('public-sources-more').locator('summary')
      // The list is the last part of the fold "Where it searches", and nothing of it is seen while that is closed (I-217)
      const search = page.getByTestId('public-search-sources')
      await expect(search).not.toHaveAttribute('open', '')
      await expect(sources).toBeHidden()
      await expect(
        page.getByRole('heading', { name: messages[language].PublicBot.settings.sources, exact: true })
      ).toBeHidden()
      // The fold opens by the keyboard too
      const searchToggle = search.locator(':scope > summary')
      await searchToggle.focus()
      await page.keyboard.press('Enter')
      await expect(sources).toBeVisible()
      // Every source is in the page, three of them in view
      await expect(sources.locator('li')).toHaveCount(5)
      await expect(sources.locator('li').nth(2)).toBeVisible()
      await expect(sources.locator('li').nth(3)).toBeHidden()
      await expect(toggle).toHaveText(/^\+ /)
      await expect(toggle).toHaveCSS('text-decoration-line', 'underline')
      await expectFits(page, `${address}/${id}`)

      // A press rolls the whole list down, and "Show fewer" under it rolls it up, leaving the visitor at the list
      await toggle.click()
      await expect(sources.locator('li').nth(4)).toBeVisible()
      await expect(toggle).toHaveText(fewer, { useInnerText: true })
      // The text that closes the list stands under it once the roll is done (the list is the height of its content only then)
      await expect
        .poll(async () => {
          const [lastBox, toggleBox] = [await sources.locator('li').nth(4).boundingBox(), await toggle.boundingBox()]
          return (lastBox?.y ?? Infinity) + (lastBox?.height ?? 0) <= (toggleBox?.y ?? 0)
        })
        .toBe(true)
      await toggle.click()
      await expect(sources.locator('li').nth(4)).toBeHidden()
      await expect(toggle).toHaveText(/^\+ /)
      await expect(toggle).toBeInViewport()

      // By the keyboard
      await toggle.focus()
      await page.keyboard.press('Enter')
      await expect(sources.locator('li').nth(4)).toBeVisible()
      await expect(toggle).toBeFocused()

      // The outer fold closes by the keyboard and opens again with the inner one as it was left
      await searchToggle.focus()
      await page.keyboard.press('Space')
      await expect(sources).toBeHidden()
      await page.keyboard.press('Space')
      await expect(sources.locator('li').nth(4)).toBeVisible()
      await expectFits(page, `${address}/${id}`)

      // With no script the list still rolls down, by the browser's own details
      const bare = await (await browser.newContext({ javaScriptEnabled: false })).newPage()
      await bare.goto(`${address}/${id}`)
      await expect(bare.getByTestId('public-sources').locator('li')).toHaveCount(5)
      await bare.getByTestId('public-search-sources').locator(':scope > summary').click()
      await bare.getByTestId('public-sources-more').locator('summary').click()
      await expect(bare.getByTestId('public-sources').locator('li').nth(4)).toBeVisible()
    })

    test('lists the bots that are public as cards, and no other, with the count, and each card leads to its bot', async ({
      browser
    }) => {
      const page = await visitor(browser)

      await page.goto(`${address}?q=${token}`)

      await expect(cardsOf(page)).toHaveCount(3)
      await expect(page.getByTestId('library-count')).toContainText('3')
      await expect(page.getByText(bots.private.name)).toHaveCount(0)
      const card = cardsOf(page).filter({ hasText: bots.news.name })
      await expect(card.getByRole('link', { name: bots.news.name, exact: true })).toHaveAttribute(
        'href',
        `${address}/${ids.news}`
      )
      await expect(card.getByText(`news-${token}`)).toBeVisible()
      await expect(card.getByText(bots.news.description ?? '')).toBeVisible()
      await expect(card.getByTestId('bot-card-likes')).toBeVisible()
      await expect(card.getByTestId('bot-card-last-run')).toContainText(messages[language].BotCard.neverRun)
      await expect(card.getByTestId('bot-card-promoted')).toHaveCount(0)
      await expectFits(page, `${address}?q=${token}`)
    })

    test('ends the page of a bot with the link that reports it, which opens a message to the service and fits a phone (task 25.9)', async ({
      browser
    }) => {
      const page = await visitor(browser)

      await page.goto(`${address}/${ids.news}`)

      const report = page
        .getByTestId('public-bot-report')
        .getByRole('link', { name: messages[language].PublicBot.report.link })
      await expect(report).toBeVisible()
      const href = (await report.getAttribute('href')) ?? ''
      expect(href.startsWith('mailto:') || href === `/${language}/terms`).toBe(true)
      if (href.startsWith('mailto:')) expect(decodeURIComponent(href)).toContain(ids.news)
      await expectFits(page, `${address}/${ids.news}`)
    })

    test('shows the channels that the owner chose with a button each, near the top of the page, and leads the press on without showing the link (I-243)', async ({
      browser
    }) => {
      const owner = await (await browser.newContext()).newPage()
      const account = await createAccount(owner.request, language, { label: 'channels' })
      await signInThroughApi(owner, account)
      const id = await makeBot(owner, language, `Channels ${token}`)
      await withLiveChannels(owner, id)
      await publishInLibrary(owner, id, {})
      const chosen = await owner.request.put(`/api/bots/${id}/profile`, {
        data: {
          channels: [
            { destinationId: 'news' },
            { destinationId: 'club', name: 'The club', link: 'https://t.me/+EndToEndInvite01' }
          ]
        }
      })
      expect(chosen.ok(), 'the channels are chosen').toBe(true)
      expect((await owner.request.post(`/api/bots/${id}/profile/snapshot`)).ok(), 'the library is updated').toBe(true)
      const channels = messages[language].PublicBot.channels

      const page = await visitor(browser)
      await page.goto(`${address}/${id}`)

      const box = page.getByTestId('public-bot-channels')
      await expect(box.getByTestId('public-bot-channel-news')).toContainText('@energy_news_channel')
      await expect(box.getByTestId('public-bot-channel-club')).toContainText('The club')
      const join = box.getByRole('link', { name: channels.joinFor.replace('{name}', 'The club') })
      await expect(join).toContainText(channels.join)
      await expect(join).toHaveAttribute('href', `/api/bots-library/bots/${id}/channels/club/join`)
      // Near the top: the button is on the first screen of the page, on a phone too
      const place = await join.boundingBox()
      expect((place?.y ?? Number.POSITIVE_INFINITY) + (place?.height ?? 0)).toBeLessThanOrEqual(
        page.viewportSize()?.height ?? 0
      )
      const html = await page.content()
      expect(html).not.toContain('EndToEndInvite01')
      expect(html).not.toContain('-1007654321098')
      await expectFits(page, `${address}/${id}`)

      const pressed = await page.request.get(`/api/bots-library/bots/${id}/channels/club/join`, { maxRedirects: 0 })
      expect(pressed.status()).toBe(302)
      expect(pressed.headers()['location']).toBe('https://t.me/+EndToEndInvite01')
      // The bot leaves the library, so that no other test of this spec finds or counts it
      expect((await owner.request.put(`/api/bots/${id}/profile`, { data: { published: false } })).ok()).toBe(true)
    })

    test('puts the bots that an admin marked on the landing page before the samples, in their order, and takes a blocked one off (task 25.8)', async ({
      browser,
      page
    }) => {
      // An admin is made, two bots are marked and one is blocked and given back, in the page of the admin area
      test.setTimeout(120_000)
      const landing = messages[language].Landing
      const admin = messages[language].AdminBotsLibrary
      const guest = await visitor(browser)
      const adminLanguage = language === 'ru' ? 'en' : language
      const shelf = guest.getByTestId('landing-bots')
      /** The landing page as a visitor reads it, read again until the server's kept list follows the act of the admin (it ends a moment after the act). */
      const landingShows = async (cards: number): Promise<void> => {
        await expect(async () => {
          await guest.goto(`/${language}`)
          await expect(shelf.getByTestId('bot-card')).toHaveCount(cards, { timeout: 1000 })
        }).toPass()
      }
      const samplesShown = async (): Promise<void> => {
        for (const subject of ['news', 'prices', 'tickets']) {
          await expect(guest.getByTestId(`example-post-${subject}`)).toBeVisible()
        }
      }
      /** The card of a bot in the admin's list, found by its name. */
      const cardOfBot = async (name: string): Promise<ReturnType<Page['getByRole']>> => {
        await page.goto(`/${language}/admin/bots-library`)
        await page.getByLabel(admin.searchLabel).fill(name)
        await page.getByRole('button', { name: admin.search, exact: true }).click()
        // The list of the bots, and not the landing page's lists above it, which hold the same names
        const card = page.getByRole('list', { name: admin.listLabel }).getByRole('listitem').filter({ hasText: name })
        await expect(card).toHaveCount(1)
        return card
      }

      await landingShows(0)
      await samplesShown()
      await adminOf(page, adminLanguage, ['bots_library.view', 'bots_library.manage'])
      try {
        // The sport bot at the first place of this language's list and the bot of the news at the second; the list of another language holds them the other way round
        // (the admin's page makes the lists, and its own spec reads it: this one reads the landing page)
        const other = language === 'uk' ? 'en' : 'uk'
        await fillListInPage(page, adminLanguage, other, [bots.news.name, bots.sport.name])
        await fillListInPage(page, adminLanguage, language, [bots.sport.name, bots.news.name])

        // The cards of the library come before the samples, in the admin's order, with the way to the whole library, and the note of the samples is theirs alone
        await landingShows(2)
        await expect(shelf.getByTestId('bot-card').first()).toContainText(bots.sport.name)
        await expect(shelf.getByTestId('bot-card').last()).toContainText(bots.news.name)
        await picture(guest, shelf, `landing-${language}`)
        // The page of another language shows the other list, in its own order (I-234)
        await expect(async () => {
          await guest.goto(`/${other}`)
          await expect(guest.getByTestId('landing-bots').getByTestId('bot-card')).toHaveCount(2, { timeout: 1000 })
        }).toPass()
        await expect(guest.getByTestId('landing-bots').getByTestId('bot-card').first()).toContainText(bots.news.name)
        await expect(guest.getByTestId('landing-bots').getByTestId('bot-card').last()).toContainText(bots.sport.name)
        await picture(guest, guest.getByTestId('landing-bots'), `landing-${other}`)
        await guest.goto(`/${language}`)
        await expect(shelf.getByRole('link', { name: bots.sport.name })).toHaveAttribute(
          'href',
          `${address}/${ids.sport}`
        )
        await expect(shelf.getByRole('link', { name: landing.examples.allBots })).toHaveAttribute('href', address)
        await expect(shelf.getByRole('heading', { level: 3, name: landing.examples.botsTitle })).toBeVisible()
        await expect(guest.getByRole('heading', { level: 3, name: landing.examples.samplesTitle })).toBeVisible()
        await expect(shelf.getByText(bots.private.name)).toHaveCount(0)
        await expect(shelf.getByText(landing.examples.make)).toHaveCount(0)
        await samplesShown()
        const before = await guest.evaluate(() => {
          const bots = document.querySelector('[data-testid="landing-bots"]')
          const samples = document.querySelector('[data-testid="landing-samples"]')
          return Boolean(bots && samples && bots.compareDocumentPosition(samples) & Node.DOCUMENT_POSITION_FOLLOWING)
        })
        expect(before).toBe(true)
        await shelf.scrollIntoViewIfNeeded()
        await expectFits(guest, `/${language} with real bots`)

        // A bot that an admin blocks leaves the page
        const sport = await cardOfBot(bots.sport.name)
        await sport.getByRole('button', { name: admin.block }).click()
        await sport.getByLabel(admin.reasonLabel).fill('A block of the spec')
        await sport.getByRole('button', { name: admin.blockNow }).click()
        await expect(sport.getByText(admin.state.blocked, { exact: true })).toBeVisible()
        await landingShows(1)
        await expect(shelf).not.toContainText(bots.sport.name)
        await sport.getByRole('button', { name: admin.unblock }).click()
        await sport.getByRole('button', { name: admin.unblockNow }).click()
        await expect(sport.getByText(admin.state.public, { exact: true })).toBeVisible()
        await landingShows(2)
      } finally {
        // The lists are emptied in the admin's page (which ends the kept list at once, as the acts of filling them did), whatever happened: the other specs read the landing page as it was.
        // A bot chosen for the first time is also in the list of its own language, so the lists of all three are emptied
        await emptyListsInPage(page, adminLanguage, ['uk', 'en', language])
      }
      await landingShows(0)
      await samplesShown()
    })

    test('leads a visitor to the sign-in from the thumb, and lets a signed-in user like once and take it back, on the card and on the page of a bot (task 25.5)', async ({
      browser
    }) => {
      const guest = await visitor(browser)
      await guest.goto(`${address}?q=${token}`)
      const signIn = cardsOf(guest).filter({ hasText: bots.news.name }).getByTestId('bot-card-likes')
      await expect(signIn).toHaveAttribute('href', new RegExp(`/${language}/sign-in\\?next=`))
      await expect(signIn).toHaveAttribute('href', new RegExp(encodeURIComponent(`/bots-library?q=${token}`)))
      await guest.goto(`${address}/${ids.news}`)
      await expect(guest.getByTestId('like-sign-in')).toHaveAttribute(
        'href',
        `/${language}/sign-in?next=${encodeURIComponent(`/bots-library/${ids.news}`)}`
      )
      await expectFits(guest, `${address}/${ids.news} for a visitor`)

      const context = await browser.newContext()
      const page = await context.newPage()
      await signInThroughApi(page, await createAccount(page.request, language, { label: 'liker' }))
      const thumb = (): ReturnType<Page['getByTestId']> =>
        cardsOf(page).filter({ hasText: bots.news.name }).getByTestId('bot-card-likes')
      await page.goto(`${address}?q=${token}`)
      await expect(thumb()).toHaveAttribute('aria-pressed', 'false')
      await expect(thumb()).toContainText('0')

      await thumb().click()
      await expect(thumb()).toHaveAttribute('aria-pressed', 'true')
      await expect(thumb()).toContainText('1')
      await page.reload()
      await expect(thumb()).toHaveAttribute('aria-pressed', 'true')
      await expect(thumb()).toContainText('1')
      await expectFits(page, `${address}?q=${token} for a user who liked`)

      // The page of the bot says the same, and its press takes the like back
      await page.goto(`${address}/${ids.news}`)
      const press = page.getByTestId('like-button')
      await expect(press).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByTestId('public-bot')).toContainText(`1`)
      await press.click()
      await expect(press).toHaveAttribute('aria-pressed', 'false')
      await expectFits(page, `${address}/${ids.news} for a user`)
      await page.goto(`${address}?q=${token}`)
      await expect(thumb()).toHaveAttribute('aria-pressed', 'false')
      await expect(thumb()).toContainText('0')
      await context.close()
    })

    test('searches the name, the description and the tags, and keeps no bot that is not public in any result', async ({
      browser
    }) => {
      const page = await visitor(browser)
      const search = page.getByRole('search', { name: text.search.label })
      const find = async (words: string): Promise<void> => {
        await page.goto(address)
        await search.getByRole('searchbox').fill(words)
        await search.getByRole('button', { name: text.search.button }).click()
        await expect(page).toHaveURL(new RegExp(`q=`))
      }

      await find(`kyiv ${token}`)
      await expect(cardsOf(page)).toHaveCount(1)
      await expect(cardsOf(page)).toContainText(bots.news.name)

      await find(`the capital ${token}`)
      await expect(cardsOf(page)).toHaveCount(1)
      await expect(cardsOf(page)).toContainText(bots.news.name)

      await find(`money-${token}`)
      await expect(cardsOf(page)).toHaveCount(1)
      await expect(cardsOf(page)).toContainText(bots.money.name)

      await find(`Private ${token}`)
      await expect(cardsOf(page)).toHaveCount(0)
      await expect(page.getByTestId('library-empty')).toBeVisible()
    })

    test('filters by tags and by language, orders, keeps the choice in the address, and the way back keeps it', async ({
      browser
    }) => {
      const page = await visitor(browser)

      await page.goto(`${address}?q=${token}`)
      if (widthOf(page) >= LG) {
        // The sidebar stands to the left of the cards, and stays in view while the page scrolls
        const [sidebar, card] = [
          await page.getByTestId('library-filters').boundingBox(),
          await cardsOf(page).first().boundingBox()
        ]
        expect((sidebar?.x ?? 0) + (sidebar?.width ?? 0)).toBeLessThanOrEqual(card?.x ?? 0)
        await expect(page.getByTestId('library-filters-folded')).toBeHidden()
      } else {
        await expect(page.getByTestId('library-filters-folded')).toBeVisible()
        await expect(page.getByTestId('library-filters')).toBeHidden()
        await expect(page.getByTestId('library-filters-folded').locator('summary')).toHaveText(text.filters.label)
      }
      await (await filtersOf(page)).getByRole('link', { name: new RegExp(`^news-${token}`) }).click()
      await expect(page).toHaveURL(new RegExp(`tag=news-${token}`))
      await expect(cardsOf(page)).toHaveCount(2)

      await (await filtersOf(page)).getByRole('link', { name: new RegExp(`^sport-${token}`) }).click()
      await expect(cardsOf(page)).toHaveCount(1)
      await expect(cardsOf(page)).toContainText(bots.sport.name)

      await (await filtersOf(page)).getByRole('link', { name: new RegExp(`^news-${token}`) }).click()
      await expect(page).not.toHaveURL(new RegExp(`tag=news-${token}`))
      await expect(cardsOf(page)).toHaveCount(1)

      await (await filtersOf(page)).getByRole('link', { name: 'English' }).click()
      await expect(page).toHaveURL(/language=en/)
      await expect(cardsOf(page)).toHaveCount(1)
      await (await filtersOf(page)).getByRole('link', { name: text.filters.anyLanguage }).click()
      await expect(page).not.toHaveURL(/language=/)

      await (await filtersOf(page)).getByRole('link', { name: text.order.newest }).click()
      await expect(page).toHaveURL(/order=newest/)
      await expect((await filtersOf(page)).getByRole('link', { name: text.order.newest })).toHaveAttribute(
        'aria-current',
        'true'
      )
      // The newest first: the bot published last is the first card
      await page.goto(`${address}?q=${token}&order=newest`)
      await expect(cardsOf(page).first()).toContainText(bots.money.name)

      // The address holds the whole choice: opened again, it is the same page, and the way back leaves it as it was
      await page.goto(`${address}?q=${token}&tag=news-${token}&language=en`)
      await expect(cardsOf(page)).toHaveCount(1)
      await page.goto(`${address}?q=${token}`)
      await page.goBack()
      await expect(page).toHaveURL(new RegExp(`tag=news-${token}&language=en`))
      await expect(cardsOf(page)).toHaveCount(1)
      await expectFits(page, `${address}?q=${token}&tag=news-${token}&language=en`)
    })

    test('says that nothing was found and leads back to the whole library', async ({ browser }) => {
      const page = await visitor(browser)

      await page.goto(`${address}?q=nothing-${token}-nothing`)

      const empty = page.getByTestId('library-empty')
      await expect(empty.getByRole('heading', { name: text.none.title })).toBeVisible()
      await expect(cardsOf(page)).toHaveCount(0)
      await empty.getByRole('link', { name: text.none.action }).click()
      await expect(page).toHaveURL(address)
      await expectFits(page, `${address} after a search with no result`)
    })

    test('has its link in the header of the cabinet and of the admin area, to the left of the language and the person', async ({
      page
    }) => {
      await adminOf(page, language === 'ru' ? 'en' : language, ['content.preview'])
      for (const area of ['app', 'admin']) {
        await page.goto(`/${language}/${area}`)
        const link = linkOf(page)
        await expect(link).toHaveAttribute('href', address)
        await expectLinkName(page, text.link)
        const [linkBox, languageBox] = await Promise.all([
          link.boundingBox(),
          page.locator('header select').first().boundingBox()
        ])
        expect(linkBox?.x ?? 0).toBeLessThan(languageBox?.x ?? 0)
        await expectFits(page, `/${language}/${area}`)
      }
    })

    test('copies a public bot from its page to a paused bot in the cabinet: a visitor signs in first, the plan is told before, and what the copy lacks is said (task 25.6)', async ({
      browser
    }) => {
      const copy = messages[language].PublicBotCopy
      const copied = messages[language].Bots.copied
      const page = await visitor(browser)
      const botAddress = `${address}/${ids.news}`

      await page.goto(botAddress)
      const signIn = page.getByTestId('copy-sign-in')
      await expect(signIn).toHaveText(copy.signIn)
      await expectFits(page, `${botAddress} for a visitor`)

      // A visitor signs in first, and comes back to the button
      const person = await createAccount(page.request, language, { label: 'copier' })
      await signIn.click()
      await expect(page).toHaveURL(/\/sign-in\?next=/)
      await page.getByLabel(messages[language].Fields.email.label, { exact: true }).fill(person.email)
      await page.getByLabel(messages[language].Fields.password.label, { exact: true }).fill(person.password)
      await page.getByRole('button', { name: messages[language].SignIn.submit }).click()
      await expect(page).toHaveURL(botAddress)
      const button = page.getByTestId('copy-button')
      await expect(button).toBeEnabled()
      await expectFits(page, `${botAddress} for a signed-in user`)

      await button.click()
      await expect(page).toHaveURL(/\/app\/bots\/[0-9a-f-]{36}\?copied=1/)
      const card = page.getByRole('region', { name: copied.title })
      await expect(card).toBeVisible()
      await expect(card.getByText(copied.where)).toBeVisible()
      await expectFits(page, 'the page of the copy')
      const bots = (await (await page.request.get('/api/bots')).json()) as { bots: { name: string; state: string }[] }
      expect(bots.bots).toEqual([expect.objectContaining({ name: bots.bots[0]?.name, state: 'paused' })])
      expect(bots.bots[0]?.name).toContain(`News of Kyiv ${token}`)

      // It leads to giving what it lacks: the first question of the guide to real work
      await card.getByRole('link', { name: copied.go }).click()
      await expect(page).toHaveURL(/\/app\/welcome\?step=where&bot=/)

      // The plan has room for one bot, which the copy took: the next copy is told of before it is made
      await page.goto(`${address}/${ids.sport}`)
      await expect(page.getByTestId('copy-limit-bots')).toBeVisible()
      await expect(page.getByTestId('copy-button')).toBeDisabled()
      await expectFits(page, `${address}/${ids.sport} with no room for a bot`)
    })

    test('asks the visitor whose address opened too many pages to wait, in their language, and lets other addresses in (I-198)', async ({
      browser
    }) => {
      // The edge of these specs passes a visitor's header on as it is, so this visitor has an address of their own, which no other spec shares
      const mine = `203.0.113.${String(10 + LANGUAGES.indexOf(language))}`
      const crowded = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': mine } })
      const page = await crowded.newPage()
      let refusal: Awaited<ReturnType<typeof page.request.post>> | undefined
      // The API of these specs lets 300 openings of pages in a sliding minute in. They are asked in batches that go together, so that the 300 come within
      // the minute whatever the speed of one answer is: one after the other, a machine that answers in more than 200 ms never reaches the limit
      for (let batch = 0; batch < 20 && refusal === undefined; batch++) {
        const answers = await Promise.all(
          Array.from({ length: 50 }, () => page.request.post('/api/bots-library/search', { data: {} }))
        )
        refusal = answers.find((answer) => answer.status() === 429)
      }
      expect(refusal?.headers()['retry-after']).toMatch(/^[1-9]\d*$/)
      expect(((await refusal?.json()) as { code: string }).code).toBe('too_many_attempts')

      for (const path of [address, `${address}/${ids.news}`]) {
        await page.goto(path)
        const busy = page.getByTestId('library-busy')
        await expect(busy).toBeVisible()
        await expect(busy).toContainText(text.busy.title)
        await expect(page.getByTestId('library-busy-wait')).toContainText(/\d/)
        await expect(busy.getByRole('link', { name: text.busy.retry })).toBeVisible()
        await expect(cardsOf(page)).toHaveCount(0)
        await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
        await expectFits(page, `${path} asking to wait`)
      }
      await crowded.close()

      // Every other address is let in at once
      const guest = await visitor(browser)
      await guest.goto(address)
      await expect(guest.getByTestId('library-busy')).toHaveCount(0)
      await expect(guest.getByRole('heading', { level: 1 })).toHaveText(text.title)
    })

    test('is hidden again at once, with every link gone, and leaves it hidden', async ({ browser, page }) => {
      await adminOf(page, language === 'ru' ? 'en' : language, ['content.visibility', 'content.preview'])
      expect((await page.request.put('/api/admin/content/bots-library', { data: { visible: false } })).ok()).toBe(true)

      const guest = await visitor(browser)
      expect((await guest.goto(address))?.status()).toBe(404)
      expect((await guest.goto(`${address}/${ids.news}`))?.status()).toBe(404)
      for (const path of [`/${language}`, `/${language}/sign-in`]) {
        await guest.goto(path)
        await expect(guest.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(linkOf(guest)).toHaveCount(0)
        await expect(guest.locator('a[href$="/bots-library"]')).toHaveCount(0)
      }
      // The admin still previews it, under a notice and kept from the search engines
      await page.goto(address)
      await expect(page.getByTestId('hidden-content-notice')).toBeVisible()
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
    })
  })
}
