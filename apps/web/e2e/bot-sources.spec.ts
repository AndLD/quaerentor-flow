import { expect, type Page, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'

const TEXTS = {
  uk: {
    title: 'Його джерела',
    kind: 'Що це',
    address: 'Адреса стрічки',
    name: 'Назва',
    private: 'Залишити приватним',
    submit: 'Додати джерело',
    added: (name: string): string => `«${name}» додано.`,
    chosen: 'Джерела цього бота',
    library: 'Бібліотека',
    add: (name: string): string => `Додати «${name}»`,
    remove: (name: string): string => `Прибрати «${name}»`,
    search: 'Пошук у бібліотеці',
    empty: 'Бібліотеці ще нічого запропонувати. Додайте власне джерело.'
  },
  en: {
    title: 'Its sources',
    kind: 'What it is',
    address: 'Feed address',
    name: 'Name',
    private: 'Keep it private',
    submit: 'Add source',
    added: (name: string): string => `${name} is added.`,
    chosen: 'This bot’s sources',
    library: 'Library',
    add: (name: string): string => `Add ${name}`,
    remove: (name: string): string => `Remove ${name}`,
    search: 'Search the library',
    empty: 'The library has nothing to suggest yet. Add your own source.'
  }
} as const

interface LibraryAnswer {
  readonly sources: readonly { readonly name: string; readonly tags?: unknown }[]
}

/** Where an admin's doing of the specs' backend is asked: the Free plan has one bot. */
const ADMIN_URL = 'http://127.0.0.1:3105'

const catalog = async (page: Page): Promise<LibraryAnswer['sources']> =>
  ((await (await page.request.get('/api/library')).json()) as LibraryAnswer).sources

for (const language of ['uk', 'en'] as const) {
  const text = TEXTS[language]

  test.describe(`the sources of a bot in ${language}`, () => {
    test('take a private source of one’s own, found by its tag for another bot, and another user sees nothing of it', async ({
      page,
      browser
    }) => {
      const { email } = await signedInAccount(page, language)
      expect((await page.request.post(`${ADMIN_URL}/?raiseBotsOf=${encodeURIComponent(email)}`)).ok()).toBe(true)
      // The model proposes the tags of a new source with its user's key
      await page.request.put('/api/account/keys/gemini', { data: { key: 'stub-key-of-the-model' } })
      const id = await makeBot(page, language)
      const other = await makeBot(page, language, 'Second')
      const name = `Grid feed ${language}`

      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('link', { name: text.title }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await expect(page.getByText(text.empty)).toBeVisible()
      await noOverflow(page)

      await page.getByLabel(text.address).fill('https://grid.example/rss')
      await page.getByLabel(text.name, { exact: true }).fill(name)
      await page.getByRole('checkbox', { name: text.private }).click()
      await page.getByRole('button', { name: text.submit }).click()
      await expect(page.getByRole('status')).toHaveText(text.added(name))
      const chosen = page.getByRole('region', { name: text.chosen })
      await expect(chosen.getByRole('button', { name: text.remove(name) })).toBeVisible()
      await noOverflow(page)

      // A runner has the model tag it
      await expect.poll(async () => (await catalog(page)).find((entry) => entry.name === name)?.tags).toBeTruthy()

      await page.goto(`/${language}/app/bots/${other}/sources`)
      const library = page.getByRole('region', { name: text.library })
      await page.getByLabel(text.search).fill('no such words')
      await expect(library.getByRole('button', { name: text.add(name) })).toBeHidden()
      await page.getByLabel(text.search).fill('')
      await library.getByRole('button', { name: 'energy', exact: true }).click()
      await library.getByRole('button', { name: text.add(name) }).click()
      await expect(chosen.getByRole('button', { name: text.remove(name) })).toBeVisible()
      await noOverflow(page)

      await chosen.getByRole('button', { name: text.remove(name) }).click()
      await expect(chosen.getByRole('button', { name: text.remove(name) })).toBeHidden()
      await expect(library.getByRole('button', { name: text.add(name) })).toBeVisible()

      const context = await browser.newContext()
      const stranger = await context.newPage()
      await signedInAccount(stranger, language)
      const theirs = await makeBot(stranger, language)
      await stranger.goto(`/${language}/app/bots/${theirs}/sources`)
      await expect(stranger.getByText(text.empty)).toBeVisible()
      expect(await catalog(stranger)).toEqual([])
      // Another user's bot is not found
      expect((await stranger.request.get(`/api/bots/${id}/sources`)).status()).toBe(404)
      await context.close()
    })
  })
}
