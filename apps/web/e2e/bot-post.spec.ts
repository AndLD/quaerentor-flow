import { expect, type Page, test } from '@playwright/test'
import { newBotOf } from '../src/lib/bots/new-bot'
import { type Language, signedInAccount } from './support/account'
import { noOverflow } from './support/bots'

/** Where the backend of the specs gives a bot to its runner, and tells what a bot has sent (apps/api/test/e2e/support/backend.mjs). */
const ADMIN_URL = 'http://127.0.0.1:3105'

const POST = {
  uk: {
    title: 'Який вигляд мають дописи',
    preview: 'Попередній перегляд',
    footer: 'Рядок 1 у кінці',
    header: 'Заголовок',
    text: 'Текст',
    icon: 'Значок',
    refused: 'Такий шаблон показати не можна.',
    save: 'Зберегти',
    saved: 'Збережено. Діє з наступного запуску.',
    wrongWord: 'У тексті є слово в дужках, якого цей рядок не приймає.',
    sample: 'Приклад ще однієї новини цієї теми',
    back: 'Назад до «Energy news»',
    run: 'Запустити зараз',
    noChannel: 'Каналу ще немає'
  },
  en: {
    title: 'How its posts look',
    preview: 'Preview',
    footer: 'Footer line 1',
    header: 'Header',
    text: 'Text',
    icon: 'Icon',
    refused: 'This template cannot be shown as it is.',
    save: 'Save',
    saved: 'Saved. The next run uses it.',
    wrongWord: 'The text has a word in braces that this line does not take.',
    sample: 'A sample of one more item of this topic',
    back: 'Back to Energy news',
    run: 'Run now',
    noChannel: 'No channel yet'
  }
} as const

const put = async (page: Page, path: string, data: object): Promise<void> => {
  const response = await page.request.put(`/api${path}`, { data })
  if (!response.ok()) throw new Error(`The setting of ${path} failed: ${String(response.status())}`)
}

/** A bot with a channel, searching the stub of Tavily with its user's keys, that the specs' runner takes; and its token. */
async function makePublishingBot(page: Page, language: Language): Promise<{ id: string; token: string }> {
  const { name, configuration } = newBotOf({ name: 'Energy news', topic: 'Energy' }, language)
  const plain = { text: '{name}', style: 'plain' }
  const destination = {
    id: 'main',
    network: 'telegram',
    channel: '@energy_channel',
    template: {
      header: { text: 'News of {date}', style: 'bold' },
      topic: { text: '{icon} {name}', style: 'bold' },
      topicPart: plain,
      item: { text: '{emoji} {title} · {source}', style: 'plain', linked: 'source' },
      footer: [{ text: '#first', style: 'plain' }]
    }
  }
  const tavily = { id: 'tavily', kind: 'tavily', enabled: true, maxCandidates: 30, searchesPerRun: 1, domains: [] }
  const response = await page.request.post('/api/bots', {
    data: {
      name,
      configuration: {
        ...configuration,
        sources: { ...configuration.sources, sources: [tavily] },
        destinations: [destination]
      }
    }
  })
  if (!response.ok()) throw new Error(`The making of a test bot failed: ${String(response.status())}`)
  const { id } = (await response.json()) as { id: string }
  // A token and keys of this bot alone, for the stubs of this run
  const token = `${String(Math.floor(Math.random() * 1e9) + 1e9)}:${'s'.repeat(35)}`
  await put(page, '/account/keys/tavily', { key: 'stub-key-of-the-search' })
  await put(page, '/account/keys/gemini', { key: 'stub-key-of-the-model' })
  await put(page, `/bots/${id}/destinations/main/token`, { token })
  const moved = await page.request.post(`${ADMIN_URL}/?runBot=${id}`)
  if (!moved.ok()) throw new Error(`The move of a test bot failed: ${String(moved.status())}`)
  return { id, token }
}

const sentBy = async (page: Page, token: string): Promise<string[]> =>
  (await (await page.request.get(`${ADMIN_URL}/?sentBy=${encodeURIComponent(token)}`)).json()) as string[]

for (const language of ['uk', 'en'] as const) {
  const text = POST[language]

  test.describe(`the post of a bot in ${language}`, () => {
    test.beforeEach(async ({ page }) => {
      await signedInAccount(page, language)
    })

    test('shows a changed footer in the preview, and in the next post that its channel gets', async ({ page }) => {
      const { id, token } = await makePublishingBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('link', { name: text.title }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      const preview = page.getByRole('region', { name: text.preview })
      await expect(preview.getByText(text.sample)).toBeVisible()
      await expect(preview.getByText('#first')).toBeVisible()

      await page.getByRole('group', { name: 'Energy' }).getByLabel(text.icon).fill('⚡')
      await page.getByRole('group', { name: text.footer }).getByLabel(text.text).fill('#changed')

      // The preview is of what is typed, before it is saved
      await expect(preview.getByText('#changed')).toBeVisible()
      await expect(preview.getByText('#first')).toHaveCount(0)
      await expect(preview.getByText('⚡ Energy')).toBeVisible()
      await noOverflow(page)
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.getByRole('status')).toHaveText(text.saved)

      await page.getByRole('link', { name: text.back }).click()
      await page.getByRole('button', { name: text.run }).click()

      await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)
      const [post = ''] = await sentBy(page, token)
      expect(post).toContain('<b>⚡ Energy</b>')
      expect(post).toContain('Нова електростанція запрацювала')
      expect(post).toMatch(/\n\n#changed$/)
    })

    test('refuses a word that a line does not take, on its field, and keeps the last preview', async ({ page }) => {
      const { id } = await makePublishingBot(page, language)
      await page.goto(`/${language}/app/bots/${id}/post`)
      const preview = page.getByRole('region', { name: text.preview })
      await expect(preview.getByText(text.sample)).toBeVisible()
      const header = page.getByRole('group', { name: text.header, exact: true }).getByLabel(text.text)

      await header.fill('News of {title}')

      await expect(preview.getByText(text.refused)).toBeVisible()
      await expect(preview.getByText(text.sample)).toBeVisible()
      await page.getByRole('button', { name: text.save }).click()
      await expect(header).toHaveAccessibleDescription(text.wrongWord)
      await expect(header).toBeFocused()
      expect(((await (await page.request.get(`/api/bots/${id}`)).json()) as { version: number }).version).toBe(1)
    })

    test('has no template while the bot has no channel', async ({ page }) => {
      const response = await page.request.post('/api/bots', {
        data: newBotOf({ name: 'Energy news', topic: 'Energy' }, language)
      })
      const { id } = (await response.json()) as { id: string }

      await page.goto(`/${language}/app/bots/${id}/post`)

      await expect(page.getByRole('region', { name: text.noChannel })).toBeVisible()
      await expect(page.getByRole('region', { name: text.preview })).toHaveCount(0)
      await noOverflow(page)
    })
  })
}
