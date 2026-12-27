import { type Browser, expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'
import { contentOf } from './support/page-content'

// The public content that admins make visible (task 14.14), with the social project's page as its first entry. The visibility is the service's
// one state, so this spec runs by itself, after the others (playwright.config.ts), and leaves the content hidden as it found it.

const MEDIA = '/content-media/social-project/cover.webp'
const HIDDEN_ADDRESS = 'social-project'
const UNKNOWN_ADDRESS = 'no-such-page'
// Words of the page, of the project and of whom it names: none may be in the answer of a hidden page
const NAMES_IT = /social|Люди Дії|People of Action|Кукур|Kukurika|rozvitok/i

const TEXT = {
  uk: {
    notFound: 'Сторінку не знайдено',
    title: 'Люди Дії',
    videoTitle: 'Відео про проєкт',
    playButton: 'Дивитися',
    leader: 'Микола Миколайович Кукуріка',
    help: 'Щоденні дайджести',
    independent: 'Quaerentor Flow — незалежний проєкт.',
    notice: 'Прихований вміст.',
    tag: 'Приховано від відвідувачів',
    adminTitle: 'Видимість сторінок',
    card: 'Сторінка соціального проєкту',
    hidden: 'Приховано від відвідувачів',
    visible: 'Видно всім',
    makeVisible: 'Показати всім',
    confirm: 'Показати всім',
    cancel: 'Скасувати',
    hide: 'Приховати',
    look: 'Подивитися'
  },
  en: {
    notFound: 'Page not found',
    title: 'People of Action',
    videoTitle: 'A video about the project',
    playButton: 'Play',
    leader: 'Mykola Mykolayovych Kukurika',
    help: 'Daily digests',
    independent: 'Quaerentor Flow is an independent project.',
    notice: 'Hidden content.',
    tag: 'Hidden from visitors',
    adminTitle: 'Page visibility',
    card: 'The social project’s page',
    hidden: 'Hidden from visitors',
    visible: 'Visible to everyone',
    makeVisible: 'Make visible',
    confirm: 'Make it visible',
    cancel: 'Cancel',
    hide: 'Hide',
    look: 'Look at it'
  }
} as const satisfies Record<Language, object>

const fitsTheScreen = (page: Page): Promise<boolean> => fitsDevice(page)

/** The answer for an address as a visitor reads it, with the address itself taken out (it is the visitor's own words) and its contents in order. */
async function answerAt(
  page: Page,
  language: Language,
  address: string
): Promise<{ status: number; body: string; headers: string }> {
  const answer = await page.request.get(`/${language}/${address}`)
  const body = contentOf((await answer.text()).replaceAll(address, '@'))
  const headers = Object.entries(answer.headers())
    .filter(([name]) => !['date', 'etag', 'content-length', 'link', 'set-cookie', 'x-nextjs-cache'].includes(name))
    .map(([name, value]) => `${name}: ${value.replaceAll(address, '@')}`)
    .sort()
    .join('\n')
  return { status: answer.status(), body, headers }
}

/** What the page says, in the order of its sections, and that no YouTube is loaded before the press. */
async function checkContent(page: Page, language: Language, requested: string[]): Promise<void> {
  const text = TEXT[language]
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(4)
  await expect(page.getByRole('link', { name: text.leader })).toHaveAttribute(
    'href',
    'https://www.rozvitok.com.ua/pro-lidera/'
  )
  await expect(page.getByTestId('service-help')).toContainText(text.help)
  await expect(page.getByText(text.independent)).toBeVisible()
  // The cover is shown whole and its file is served; nothing starts by itself
  const cover = page.locator(`img[src="${MEDIA}"]`)
  await expect(cover).toBeVisible()
  expect(await cover.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  expect(await page.locator('video').evaluate((video: HTMLVideoElement) => video.autoplay || !video.paused)).toBe(false)
  // Before the press nothing of YouTube is asked for, and no frame is there
  expect(requested.filter((url) => /youtube|ytimg|googlevideo|google/i.test(new URL(url).hostname))).toEqual([])
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(await fitsTheScreen(page)).toBe(true)
}

/** A visitor with no session, in a browser of their own; the addresses it asks for are kept in `requested`. */
async function visitor(browser: Browser, requested: string[] = []): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  page.on('request', (request) => requested.push(request.url()))
  return page
}

/** A frame that the video's host would send, so that no spec depends on the network. */
const stubPlayer = async (page: Page): Promise<void> => {
  await page.route('https://www.youtube-nocookie.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<p>player</p>' })
  )
}

/** The press on play loads the video's frame from the host that sets no cookie, and nothing else of YouTube. */
async function pressPlay(page: Page, language: Language): Promise<void> {
  await stubPlayer(page)
  await page.getByRole('button', { name: new RegExp(TEXT[language].playButton) }).click()
  await expect(page.locator('iframe')).toHaveAttribute(
    'src',
    /^https:\/\/www\.youtube-nocookie\.com\/embed\/4dXGBVL6YLY\?/
  )
  await expect(page.getByTestId('video-play')).toHaveCount(0)
}

/** The links of a page to the social project's. */
const linksToIt = (page: Page, language: Language): ReturnType<Page['locator']> =>
  page.locator(`a[href="/${language}/social-project"]`)

/** The addresses that the header's menu leads to (I-226): the menu "Services" from 1024 pixels up, the phone's one menu below it, opened and closed again. */
async function menuAddresses(page: Page, language: Language): Promise<string[]> {
  const words = messages[language].Site.nav
  const wide = (page.viewportSize()?.width ?? 0) >= 1024
  const opener = page.getByRole('banner').getByRole('button', { name: wide ? words.services : words.menu })
  await opener.click()
  const addresses = await page
    .getByRole('menuitem')
    .evaluateAll((items) => items.map((item) => item.getAttribute('href') ?? ''))
  await page.keyboard.press('Escape')
  await expect(opener).toHaveAttribute('aria-expanded', 'false')
  return addresses
}

test.describe.configure({ mode: 'serial' })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]
  // The page lists every entry of the catalog: this spec looks at the social project's card
  const card = (page: Page): ReturnType<Page['locator']> => page.getByRole('region', { name: text.card })

  test.describe(`the public content in ${language}`, () => {
    test('is hidden by default: a visitor gets the not-found page, no link and no file', async ({ browser }) => {
      const page = await visitor(browser)

      const answer = await page.goto(`/${language}/social-project`)
      expect(answer?.status()).toBe(404)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.notFound)
      await expect(page.getByText(text.title)).toHaveCount(0)

      await page.goto(`/${language}`)
      await expect(linksToIt(page, language)).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      // The header's menu has no entry for it (I-226); the words and the address of the page are in the raw page and payload nowhere, as checked below
      expect(await menuAddresses(page, language)).not.toContain(`/${language}/social-project`)

      // A hidden page answers as an address nothing serves does, and neither names the project, in the page, its payload or its headers
      const hidden = await answerAt(page, language, HIDDEN_ADDRESS)
      const unknown = await answerAt(page, language, UNKNOWN_ADDRESS)
      expect(hidden.status).toBe(404)
      expect(hidden).toEqual(unknown)
      for (const answer of [hidden, unknown]) expect(`${answer.body}\n${answer.headers}`).not.toMatch(NAMES_IT)

      const file = await page.request.get(MEDIA)
      expect(file.status()).toBe(404)
      const api = await page.request.get('/api/site/content')
      expect(await api.json()).toEqual({ entries: [] })
      expect(api.headers()['cache-control']).toBe('no-store')
    })

    test('stays hidden from a signed-in user and from an admin who may not preview it', async ({ page }) => {
      await signedInAccount(page, language)
      expect((await page.goto(`/${language}/social-project`))?.status()).toBe(404)
      await expect(linksToIt(page, language)).toHaveCount(0)
      await page.goto(`/${language}`)
      await expect(linksToIt(page, language)).toHaveCount(0)

      const other = await adminOf(page, language, ['content.manage'])
      expect(other.email).toContain('@')
      expect((await page.goto(`/${language}/social-project`))?.status()).toBe(404)
      expect((await page.request.get(MEDIA)).status()).toBe(404)
      // Its page of the admin area does not exist for them either
      expect((await page.goto(`/${language}/admin/content`))?.status()).toBe(404)
    })

    test('shows an admin who may preview it the page under a notice, kept from the search engines, with the card and the file', async ({
      page
    }) => {
      await adminOf(page, language, ['content.preview'])
      const requested: string[] = []
      page.on('request', (request) => requested.push(request.url()))

      const answer = await page.goto(`/${language}/social-project`)
      expect(answer?.status()).toBe(200)
      await checkContent(page, language, requested)
      await expect(page.getByTestId('hidden-content-notice')).toContainText(text.notice)
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)

      const file = await page.request.get(MEDIA)
      expect(file.status()).toBe(200)
      expect(file.headers()['content-type']).toBe('image/webp')
      expect(file.headers()['cache-control']).toBe('private, no-store')

      await page.goto(`/${language}`)
      await expect(linksToIt(page, language)).toBeVisible()
      await expect(linksToIt(page, language).getByTestId('hidden-content-tag')).toHaveText(text.tag)

      // The page of the admin area shows it without a switch: the admin may look, not switch
      await page.goto(`/${language}/admin/content`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.adminTitle)
      await expect(card(page).getByTestId('content-state')).toHaveText(text.hidden)
      await expect(card(page).getByRole('button', { name: text.makeVisible })).toHaveCount(0)
      await expect(card(page).getByRole('link', { name: text.look })).toBeVisible()
      expect(await fitsTheScreen(page)).toBe(true)
    })

    test('is switched on after a confirmation and off again at once, and the audit log keeps both', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['content.visibility', 'content.preview', 'audit.view'])
      const requested: string[] = []
      const guest = await visitor(browser, requested)
      await page.goto(`/${language}/admin/content`)
      await expect(card(page).getByTestId('content-state')).toHaveText(text.hidden)
      expect(await fitsTheScreen(page)).toBe(true)

      // A question first, and nothing is switched by declining it
      await card(page).getByRole('button', { name: text.makeVisible }).click()
      await page.getByRole('dialog').getByRole('button', { name: text.cancel }).click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect((await guest.goto(`/${language}/social-project`))?.status()).toBe(404)

      await card(page).getByRole('button', { name: text.makeVisible }).click()
      await page.getByRole('dialog').getByRole('button', { name: text.confirm }).click()
      await expect(card(page).getByTestId('content-state')).toHaveText(text.visible)

      // At once, with no deployment: a visitor reads the page, finds the card and the file
      expect((await guest.goto(`/${language}/social-project`))?.status()).toBe(200)
      await checkContent(guest, language, requested)
      await pressPlay(guest, language)
      await expect(guest.getByTestId('hidden-content-notice')).toHaveCount(0)
      await expect(guest.locator('meta[name="robots"]')).toHaveCount(0)
      await guest.goto(`/${language}`)
      await expect(linksToIt(guest, language)).toBeVisible()
      await expect(guest.getByTestId('hidden-content-tag')).toHaveCount(0)
      expect(await menuAddresses(guest, language)).toContain(`/${language}/social-project`)
      expect((await guest.request.get(MEDIA)).status()).toBe(200)

      await card(page).getByRole('button', { name: text.hide }).click()
      await expect(card(page).getByTestId('content-state')).toHaveText(text.hidden)

      expect((await guest.goto(`/${language}/social-project`))?.status()).toBe(404)
      await guest.goto(`/${language}`)
      await expect(linksToIt(guest, language)).toHaveCount(0)
      expect(await menuAddresses(guest, language)).not.toContain(`/${language}/social-project`)
      expect((await guest.request.get(MEDIA)).status()).toBe(404)

      const log = await page.request.post('/api/admin/audit/search', { data: { action: 'content.visibility' } })
      const { entries } = (await log.json()) as { entries: { action: string; target: { type: string; id: string } }[] }
      expect(entries.length).toBeGreaterThanOrEqual(2)
      expect(
        entries.slice(0, 2).every(({ target }) => target.type === 'content' && target.id === 'social-project')
      ).toBe(true)
    })
  })
}
