import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { makeBot } from './support/bots'
import { fitsDevice } from './support/device-width'
import { seedReader } from './support/readers'

// The readers of a bot on its page of channels (task 27.4): the owner who holds `readers.manage` sees the owner's own chat and the readers in the card of the
// digest, adds and takes out a reader, makes a link for this bot or is shown the working one again, and is warned of a language; the card of anyone else is as it
// was before readers. Each spec makes its own bot and its own reader.

const LANGUAGES = ['uk', 'en', 'ru', 'fr', 'de', 'pl'] as const satisfies readonly AccountLanguage[]
type Language = (typeof LANGUAGES)[number]
/** A language other than the bot's, which its reader is spoken to in. */
const OTHER: Readonly<Record<Language, Language>> = { uk: 'en', en: 'uk', ru: 'uk', fr: 'en', de: 'en', pl: 'en' }

async function copied(page: Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText())
}

const linksOf = async (page: Page, botId: string): Promise<{ id: string; language: string }[]> =>
  (
    (await (await page.request.get('/api/admin/readers/links')).json()) as {
      links: { id: string; botId: string; language: string }[]
    }
  ).links.filter((link) => link.botId === botId)

for (const language of ['uk', 'en'] as const) {
  const t = messages[language].Bots.channels.readers
  const admin = messages[language].AdminReaders
  const digest = messages[language].Bots.channels.digest

  test.describe(`the readers on the page of channels in ${language}`, () => {
    test('lists the own chat and the readers, adds and takes one out, and says why nothing goes where the bot has no key', async ({
      page
    }) => {
      await adminOf(page, language, ['readers.view', 'readers.manage'])
      const tag = Math.random().toString(36).slice(2, 8)
      const botId = await makeBot(page, language)
      const reads = OTHER[language]
      const id = await seedReader(page, { nickname: `rdr${tag}`, name: 'Added Reader', language: reads })
      await page.goto(`/${language}/app/bots/${botId}/channels`)
      const card = page.getByRole('region', { name: digest.title })

      // The own chat is the first entry of the list; the bot has no key to work on, which the card says in one line
      const entries = card.getByRole('list', { name: t.entries }).getByRole('listitem')
      await expect(entries.first()).toContainText(t.ownChat)
      await expect(card.getByText(t.none)).toBeVisible()
      await expect(card.getByTestId('readers-no-key')).toContainText(t.noKey)
      await expect(card.getByTestId('readers-no-key').getByRole('link', { name: t.noKeyLink })).toHaveAttribute(
        'href',
        `/${language}/app/bots/${botId}/keys`
      )
      expect(await fitsDevice(page)).toBe(true)

      // Added from those who came by an invitation, with the caution of the language and no stop
      await card.getByRole('button', { name: t.add, exact: true }).click()
      await card.getByRole('searchbox').fill(`rdr${tag}`)
      await card.getByRole('button', { name: admin.filter, exact: true }).click()
      const candidate = card.getByRole('list', { name: t.candidates }).getByRole('listitem')
      await expect(candidate).toHaveCount(1)
      await expect(candidate.getByRole('status')).toContainText(admin.differs.slice(0, 12))
      expect(await fitsDevice(page)).toBe(true)
      await candidate.getByRole('button', { name: t.addFor.replace('{name}', `rdr${tag}`) }).click()
      await expect(entries.nth(1)).toContainText(`@rdr${tag}`)
      await expect(entries.nth(1)).toContainText(admin.states.active)
      // The bot had no digest: the readers get the posts through one, with the owner's own chat off
      const saved = (await (await page.request.get(`/api/bots/${botId}`)).json()) as {
        configuration: { destinations: { network: string; mode: string }[] }
      }
      expect(saved.configuration.destinations.find((each) => each.network === 'telegram-digest')?.mode).toBe('off')
      const listed = (await (await page.request.get(`/api/bots/${botId}/readers`)).json()) as {
        readers: { telegramId: string }[]
      }
      expect(listed.readers.map((reader) => reader.telegramId)).toEqual([id])

      // The owner's own chat is off and the readers get the posts, so the bot runs: its page shows a next run and no word that no channel is live
      await page.goto(`/${language}/app/bots/${botId}`)
      await expect(page.getByText(messages[language].Bots.noLive)).toHaveCount(0)
      await expect(page.getByText(messages[language].Bots.noNextRunNoLive)).toHaveCount(0)
      await page.goto(`/${language}/app/bots/${botId}/channels`)

      // Taken out, and the person stays a reader of the service
      await entries
        .nth(1)
        .getByRole('button', { name: t.takeOutFor.replace('{name}', `rdr${tag}`) })
        .click()
      await expect(entries).toHaveCount(1)
      expect(
        ((await (await page.request.get(`/api/bots/${botId}/readers`)).json()) as { readers: unknown[] }).readers
      ).toHaveLength(0)
      const kept = await page.request.post('/api/admin/readers/search', { data: { search: id } })
      expect(((await kept.json()) as { readers: { state: string }[] }).readers[0]?.state).toBe('active')
    })

    test('makes a link for this bot with its language shown first, and shows the working one of a language again', async ({
      page
    }) => {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
      await adminOf(page, language, ['readers.view', 'readers.manage'])
      const botId = await makeBot(page, language)
      await page.goto(`/${language}/app/bots/${botId}/channels`)
      const card = page.getByRole('region', { name: digest.title })
      await card.getByRole('button', { name: t.copyLink }).click()

      // No bot to choose: the language begins as the bot's and is said before the link is made
      await expect(page.getByLabel(admin.forLabel, { exact: true })).toHaveCount(0)
      await expect(page.getByLabel(admin.languageLabel)).toHaveValue(language)
      await expect(page.getByTestId('language-note')).toBeVisible()
      await page.getByRole('button', { name: admin.make }).click()
      const made = page.getByRole('region', { name: admin.madeTitle })
      await expect(made.getByRole('button')).toHaveText([admin.copyTelegram, admin.copySite])
      await made.getByTestId('copy-telegram').click()
      await expect(made.getByText(admin.copied)).toBeVisible()
      const first = new URL(await copied(page))
      expect(first.hostname).toBe('t.me')
      expect(await linksOf(page, botId)).toHaveLength(1)
      expect(await fitsDevice(page)).toBe(true)

      // The same language again: the same link, and none is made
      await page.getByRole('button', { name: admin.make }).click()
      const again = page.getByRole('region', { name: admin.workingTitle })
      await again.getByTestId('copy-telegram').click()
      await expect(again.getByText(admin.copied)).toBeVisible()
      expect(await copied(page)).toBe(first.toString())
      expect(await linksOf(page, botId)).toHaveLength(1)

      // Another language warns that the person is spoken to in a language other than the posts, and a link of it is made
      const reads = OTHER[language]
      await page.getByLabel(admin.languageLabel).selectOption(reads)
      await expect(page.getByText(admin.differs.slice(0, 12), { exact: false }).first()).toBeVisible()
      await page.getByRole('button', { name: admin.make }).click()
      await expect(page.getByRole('region', { name: admin.madeTitle })).toBeVisible()
      expect((await linksOf(page, botId)).map((link) => link.language).sort()).toEqual([language, reads].sort())
    })

    test('warns where the language of a bot with readers is changed, and stops nothing', async ({ page }) => {
      await adminOf(page, language, ['readers.view', 'readers.manage'])
      const botId = await makeBot(page, language)
      const reads = OTHER[language]
      const id = await seedReader(page, {
        nickname: `lng${Math.random().toString(36).slice(2, 8)}`,
        name: 'Reader',
        language: reads
      })
      expect((await page.request.put(`/api/admin/readers/${id}/bots/${botId}`)).status()).toBe(200)
      await page.goto(`/${language}/app/bots/${botId}/post`)
      const warning = page.getByTestId('readers-language-warning')
      await expect(warning).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)

      // Changed to the reader's own language, there is nothing to warn of; back to another, it is there again
      const select = page.getByLabel(messages[language].Bots.post.language, { exact: true })
      await select.selectOption(reads)
      await expect(warning).toHaveCount(0)
      await select.selectOption(language)
      await expect(warning).toBeVisible()
    })

    test('leaves the card as it was for a bot of an owner without the permission, and tells the API nothing of readers', async ({
      page
    }) => {
      await signedInAccount(page, language)
      const botId = await makeBot(page, language)
      await page.goto(`/${language}/app/bots/${botId}/channels`)
      const card = page.getByRole('region', { name: digest.title })
      await expect(card).toBeVisible()
      await expect(card.getByText(t.title, { exact: true })).toHaveCount(0)
      await expect(card.getByTestId('bot-readers')).toHaveCount(0)
      await expect(page.getByTestId('readers-no-key')).toHaveCount(0)
      expect((await page.request.get(`/api/bots/${botId}/readers`)).status()).toBe(404)
      expect((await page.request.get(`/api/bots/${botId}/readers`)).status()).toBe(
        (await page.request.get('/api/bots/00000000-0000-4000-8000-000000000000/readers')).status()
      )
      await page.goto(`/${language}/app/bots/${botId}/post`)
      await expect(page.getByTestId('readers-language-warning')).toHaveCount(0)
    })
  })
}

// The six languages at the width of the device: the card with its list, the form of adding and the form of a link make no page that scrolls sideways
for (const language of LANGUAGES) {
  test(`fits the width of the device with the readers of a bot in ${language}`, async ({ page }) => {
    const t = messages[language].Bots.channels.readers
    await adminOf(page, language, ['readers.view', 'readers.manage'])
    const botId = await makeBot(page, language)
    const id = await seedReader(page, {
      nickname: `wide${Math.random().toString(36).slice(2, 8)}_with_a_long_nickname`,
      name: 'A Reader With A Rather Long Name Of Their Own',
      language: OTHER[language]
    })
    expect((await page.request.put(`/api/admin/readers/${id}/bots/${botId}`)).status()).toBe(200)
    await page.goto(`/${language}/app/bots/${botId}/channels`)
    const card = page.getByRole('region', { name: messages[language].Bots.channels.digest.title })
    await expect(card.getByTestId('bot-reader')).toHaveCount(1)
    expect(await fitsDevice(page)).toBe(true)
    await card.getByRole('button', { name: t.add, exact: true }).click()
    await expect(card.getByRole('list', { name: t.candidates }).or(card.getByText(t.noneToAdd))).toBeVisible()
    expect(await fitsDevice(page)).toBe(true)
    await card.getByRole('button', { name: t.copyLink }).click()
    await card.getByRole('button', { name: messages[language].AdminReaders.make }).click()
    await expect(card.getByTestId('reader-link-copy')).toBeVisible()
    expect(await fitsDevice(page)).toBe(true)
    await page.goto(`/${language}/app/bots/${botId}/post`)
    await expect(page.getByTestId('readers-language-warning')).toBeVisible()
    expect(await fitsDevice(page)).toBe(true)
  })
}
