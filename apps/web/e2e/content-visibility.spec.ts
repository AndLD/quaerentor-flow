import { type Browser, expect, type Page, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'

// The public content that admins make visible (task 14.14), with the social project's page as its first entry. The visibility is the service's
// one state, so this spec runs by itself, after the others (playwright.config.ts), and leaves the content hidden as it found it.

const MEDIA = '/content-media/social-project/placeholder.png'

const TEXT = {
  uk: {
    notFound: 'Сторінку не знайдено',
    title: 'Соціальний проєкт',
    notice: 'Прихований вміст.',
    tag: 'Приховано від відвідувачів',
    adminTitle: 'Вміст сайту',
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
    title: 'The social project',
    notice: 'Hidden content.',
    tag: 'Hidden from visitors',
    adminTitle: 'Website content',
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

const fitsTheScreen = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

/** A visitor with no session, in a browser of their own. */
async function visitor(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage()
}

/** The links of a page to the social project's. */
const linksToIt = (page: Page, language: Language): ReturnType<Page['locator']> =>
  page.locator(`a[href="/${language}/social-project"]`)

test.describe.configure({ mode: 'serial' })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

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

      const answer = await page.goto(`/${language}/social-project`)
      expect(answer?.status()).toBe(200)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await expect(page.getByTestId('hidden-content-notice')).toContainText(text.notice)
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
      expect(await fitsTheScreen(page)).toBe(true)

      const file = await page.request.get(MEDIA)
      expect(file.status()).toBe(200)
      expect(file.headers()['content-type']).toBe('image/png')
      expect(file.headers()['cache-control']).toBe('private, no-store')

      await page.goto(`/${language}`)
      await expect(linksToIt(page, language)).toBeVisible()
      await expect(page.getByTestId('hidden-content-tag')).toHaveText(text.tag)

      // The page of the admin area shows it without a switch: the admin may look, not switch
      await page.goto(`/${language}/admin/content`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.adminTitle)
      await expect(page.getByTestId('content-state')).toHaveText(text.hidden)
      await expect(page.getByRole('button', { name: text.makeVisible })).toHaveCount(0)
      await expect(page.getByRole('link', { name: text.look })).toBeVisible()
      expect(await fitsTheScreen(page)).toBe(true)
    })

    test('is switched on after a confirmation and off again at once, and the audit log keeps both', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['content.visibility', 'content.preview', 'audit.view'])
      const guest = await visitor(browser)
      await page.goto(`/${language}/admin/content`)
      await expect(page.getByTestId('content-state')).toHaveText(text.hidden)
      expect(await fitsTheScreen(page)).toBe(true)

      // A question first, and nothing is switched by declining it
      await page.getByRole('button', { name: text.makeVisible }).click()
      await page.getByRole('dialog').getByRole('button', { name: text.cancel }).click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect((await guest.goto(`/${language}/social-project`))?.status()).toBe(404)

      await page.getByRole('button', { name: text.makeVisible }).click()
      await page.getByRole('dialog').getByRole('button', { name: text.confirm }).click()
      await expect(page.getByTestId('content-state')).toHaveText(text.visible)

      // At once, with no deployment: a visitor reads the page, finds the card and the file
      expect((await guest.goto(`/${language}/social-project`))?.status()).toBe(200)
      await expect(guest.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await expect(guest.getByTestId('hidden-content-notice')).toHaveCount(0)
      await expect(guest.locator('meta[name="robots"]')).toHaveCount(0)
      await guest.goto(`/${language}`)
      await expect(linksToIt(guest, language)).toBeVisible()
      await expect(guest.getByTestId('hidden-content-tag')).toHaveCount(0)
      expect((await guest.request.get(MEDIA)).status()).toBe(200)

      await page.getByRole('button', { name: text.hide }).click()
      await expect(page.getByTestId('content-state')).toHaveText(text.hidden)

      expect((await guest.goto(`/${language}/social-project`))?.status()).toBe(404)
      await guest.goto(`/${language}`)
      await expect(linksToIt(guest, language)).toHaveCount(0)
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
