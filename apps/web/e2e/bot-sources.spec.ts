import { expect, type Page, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'
import { ADMIN_URL } from './support/ports'

const TEXTS = {
  uk: {
    title: 'Джерела',
    kind: 'Що це',
    address: 'Адреса стрічки',
    name: 'Назва',
    private: 'Залишити приватним',
    open: 'Додати власне джерело',
    submit: 'Додати джерело',
    cancel: 'Скасувати',
    discard: 'Відкинути',
    keep: 'Продовжити',
    leave: 'Відкинути те, що ви ввели?',
    added: (name: string): string => `«${name}» додано.`,
    chosen: 'Джерела цього бота',
    library: 'Бібліотека',
    add: (name: string): string => `Додати «${name}»`,
    remove: (name: string): string => `Прибрати «${name}»`,
    keepPrivate: (name: string): string => `Зробити «${name}» приватним`,
    stays: 'Джерело залишається в бібліотеці',
    libraryLink: 'Бібліотека ботів',
    search: 'Пошук у бібліотеці',
    empty: 'Бібліотеці ще нічого запропонувати. Додайте власне джерело.'
  },
  en: {
    title: 'Sources',
    kind: 'What it is',
    address: 'Feed address',
    name: 'Name',
    private: 'Keep it private',
    open: 'Add your own source',
    submit: 'Add source',
    cancel: 'Cancel',
    discard: 'Throw it away',
    keep: 'Keep editing',
    leave: 'Throw away what you typed?',
    added: (name: string): string => `${name} is added.`,
    chosen: 'This bot’s sources',
    library: 'Library',
    add: (name: string): string => `Add ${name}`,
    remove: (name: string): string => `Remove ${name}`,
    keepPrivate: (name: string): string => `Keep ${name} private`,
    stays: 'The source stays in the library',
    libraryLink: 'Bots library',
    search: 'Search the library',
    empty: 'The library has nothing to suggest yet. Add your own source.'
  }
} as const

interface LibraryAnswer {
  readonly sources: readonly { readonly name: string; readonly tags?: unknown }[]
}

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

      // The list is empty: the button stands in its card, and opens the form in a window
      const chosen = page.getByRole('region', { name: text.chosen })
      const opener = chosen.getByRole('button', { name: text.open })
      await opener.click()
      const window = page.getByRole('dialog', { name: text.open })
      await noOverflow(page)
      await window.getByLabel(text.address).fill('https://grid.example/rss')
      await window.getByRole('button', { name: text.cancel }).click()
      await expect(window.getByText(text.leave)).toBeVisible()
      await window.getByRole('button', { name: text.discard }).click()
      await expect(window).toBeHidden()
      await expect(opener).toBeFocused()

      await opener.click()
      await window.getByLabel(text.address).fill('https://grid.example/rss')
      await window.getByLabel(text.name, { exact: true }).fill(name)
      await window.getByRole('checkbox', { name: text.private }).click()
      await window.getByRole('button', { name: text.submit }).click()
      await expect(window).toBeHidden()
      await expect(page.getByRole('status')).toHaveText(text.added(name))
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

    test('keep a source of the bot from the public by a checkbox, which stays after a reload and is switched off again', async ({
      page
    }) => {
      await signedInAccount(page, language)
      const id = await makeBot(page, language)
      // An address of its own: a feed that others add too would join the library and be shared by them
      const host = `marked-${crypto.randomUUID().slice(0, 8)}.example`
      const name = `Marked feed ${language} ${host}`
      await page.goto(`/${language}/app/bots/${id}/sources`)
      const chosen = page.getByRole('region', { name: text.chosen })
      await chosen.getByRole('button', { name: text.open }).click()
      const window = page.getByRole('dialog', { name: text.open })
      await window.getByLabel(text.address).fill(`https://${host}/rss`)
      await window.getByLabel(text.name, { exact: true }).fill(name)
      await window.getByRole('button', { name: text.submit }).click()
      await expect(window).toBeHidden()

      // The note says what the mark does and leads to the page of the bots library
      await expect(chosen.getByRole('link', { name: text.libraryLink })).toHaveAttribute(
        'href',
        `/${language}/app/bots/${id}/library`
      )
      const box = chosen.getByRole('checkbox', { name: text.keepPrivate(name) })
      await expect(box).not.toBeChecked()
      await box.click()
      await expect(box).toBeChecked()
      // The entry that this bot alone used is private now, so that nothing of it stays in the library
      await expect(chosen.getByText(text.stays)).toBeHidden()
      await noOverflow(page)

      await page.reload()
      await expect(chosen.getByRole('checkbox', { name: text.keepPrivate(name) })).toBeChecked()
      const read = await page.request.get(`/api/bots/${id}/sources`)
      expect(((await read.json()) as { sources: { private: boolean }[] }).sources).toEqual([
        expect.objectContaining({ private: true, shared: false })
      ])

      await chosen.getByRole('checkbox', { name: text.keepPrivate(name) }).click()
      await expect(chosen.getByRole('checkbox', { name: text.keepPrivate(name) })).not.toBeChecked()
      await noOverflow(page)
    })
  })
}
