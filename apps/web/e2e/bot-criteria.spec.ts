import type { BotConfiguration } from '@quaerentor/contracts'
import { expect, type Page, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'

const CRITERIA = {
  uk: {
    title: 'Критерії пошуку',
    back: 'Назад до «Energy news»',
    topic: (number: number): string => `Тема ${String(number)}`,
    topicName: 'Назва теми',
    words: 'Слова, що включають',
    queries: 'Пошукові запити',
    addTopic: 'Додати тему',
    limit: 'Ваш тариф дозволяє не більше ніж 2 теми в одному боті.',
    addGroup: 'Додати групу',
    group: 'Група 1',
    groupName: 'Назва групи',
    groupWords: 'Слова, що виключають',
    googleNews: 'Google News',
    bingNews: 'Bing News',
    tavily: 'Пошук в інтернеті (Tavily)',
    noSource: 'Увімкніть хоча б одне джерело.',
    blocked: 'Заблоковані сайти',
    save: 'Зберегти',
    saved: 'Збережено. Діє з наступного запуску.',
    longQuery: 'Запит 2 довший за 400 символів. Скоротіть його.',
    changedMeanwhile: 'Бота тим часом змінили'
  },
  en: {
    title: 'Search criteria',
    back: 'Back to Energy news',
    topic: (number: number): string => `Topic ${String(number)}`,
    topicName: 'Topic name',
    words: 'Words that include',
    queries: 'Search queries',
    addTopic: 'Add a topic',
    limit: 'Your plan allows at most 2 topics in a bot.',
    addGroup: 'Add a group',
    group: 'Group 1',
    groupName: 'Group name',
    groupWords: 'Words that exclude',
    googleNews: 'Google News',
    bingNews: 'Bing News',
    tavily: 'Web search (Tavily)',
    noSource: 'Switch on at least one source.',
    blocked: 'Blocked sites',
    save: 'Save',
    saved: 'Saved. The next run uses it.',
    longQuery: 'Query 2 is longer than 400 characters. Make it shorter.',
    changedMeanwhile: 'This bot was changed meanwhile'
  }
} as const

interface SavedBot {
  readonly version: number
  readonly configuration: BotConfiguration
}

async function savedBot(page: Page, id: string): Promise<SavedBot> {
  return (await (await page.request.get(`/api/bots/${id}`)).json()) as SavedBot
}

for (const language of ['uk', 'en'] as const) {
  const text = CRITERIA[language]

  test.describe(`the search criteria in ${language}`, () => {
    let id: string

    test.beforeEach(async ({ page }) => {
      await signedInAccount(page, language)
      id = await makeBot(page, language)
    })

    test('are opened from the bot, and take a topic up to the limit of the plan, words that exclude and a blocked site', async ({
      page
    }) => {
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('link', { name: text.title }).click()
      await expect(page).toHaveURL(`/${language}/app/bots/${id}/search`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await noOverflow(page)

      await page.getByRole('button', { name: text.addTopic }).click()
      await expect(page.getByRole('button', { name: text.addTopic })).toBeDisabled()
      await expect(page.getByText(text.limit)).toBeVisible()
      const topic = page.getByRole('group', { name: text.topic(2) })
      await topic.getByLabel(text.topicName).fill('Sport')
      await topic.getByLabel(text.words).fill('football\nthe cup')
      await topic.getByLabel(text.queries).fill('football results\nthe cup final')
      await page.getByRole('button', { name: text.addGroup }).click()
      const group = page.getByRole('group', { name: text.group })
      await group.getByLabel(text.groupName).fill('Ads')
      await group.getByLabel(text.groupWords).fill('discount')
      await page.getByLabel(text.blocked).fill('ads.example')
      await expect(page.getByRole('checkbox', { name: text.tavily })).toBeDisabled()
      await noOverflow(page)
      await page.getByRole('button', { name: text.save, exact: true }).click()

      await expect(page.getByRole('status')).toHaveText(text.saved)
      const { version, configuration } = await savedBot(page, id)
      expect(version).toBe(2)
      expect(configuration).toMatchObject({
        topics: [{ name: 'Energy' }, { name: 'Sport' }],
        include: [
          { queries: ['Energy'] },
          { words: ['football', 'the cup'], queries: ['football results', 'the cup final'] }
        ],
        exclude: [{ group: 'Ads', words: ['discount'] }],
        // A run of three queries needs three searches of its source
        sources: {
          sources: [
            { kind: 'google-news-rss', searchesPerRun: 3 },
            { kind: 'bing-news-rss', enabled: false }
          ],
          blocked: ['ads.example']
        }
      })
      await page.reload()
      await expect(topic.getByLabel(text.queries)).toHaveValue('football results\nthe cup final')

      await page.getByRole('link', { name: text.back }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Energy news')
    })

    test('offer Bing News beside Google News, switched off, and switch it on in the bot, in its market (28.6, 28.7)', async ({
      page
    }) => {
      await page.goto(`/${language}/app/bots/${id}/search`)
      const bing = page.getByRole('checkbox', { name: text.bingNews })
      await expect(bing).not.toBeChecked()
      await expect(page.getByRole('checkbox', { name: text.googleNews })).toBeChecked()
      // A new bot has both services in its card, as the server gives them: Bing News stands in it switched off (28.7)
      expect(
        (await savedBot(page, id)).configuration.sources.sources.map(({ kind, enabled }) => [kind, enabled])
      ).toEqual([
        ['google-news-rss', true],
        ['bing-news-rss', false]
      ])
      await noOverflow(page)

      await bing.click()
      await page.getByRole('button', { name: text.save, exact: true }).click()

      await expect(page.getByRole('status')).toHaveText(text.saved)
      const { configuration } = await savedBot(page, id)
      expect(configuration.sources.sources).toMatchObject([
        { kind: 'google-news-rss', enabled: true },
        {
          kind: 'bing-news-rss',
          enabled: true,
          market: language === 'uk' ? 'uk-UA' : 'en-US',
          url: 'https://www.bing.com/news/search',
          searchesPerRun: 1
        }
      ])
      await page.reload()
      await expect(page.getByRole('checkbox', { name: text.bingNews })).toBeChecked()
      await noOverflow(page)
    })

    test('refuse a query too long on its field and a bot with no source, and nothing is saved', async ({ page }) => {
      await page.goto(`/${language}/app/bots/${id}/search`)
      const queries = page.getByRole('group', { name: text.topic(1) }).getByLabel(text.queries)

      await queries.fill(`short\n${'x'.repeat(401)}`)
      await page.getByRole('checkbox', { name: text.googleNews }).click()
      await page.getByRole('button', { name: text.save, exact: true }).click()

      await expect(queries).toHaveAttribute('aria-invalid', 'true')
      await expect(queries).toHaveAccessibleDescription(text.longQuery)
      await expect(queries).toBeFocused()
      await expect(page.getByText(text.noSource)).toBeVisible()
      expect((await savedBot(page, id)).version).toBe(1)
    })

    test('are not saved over a change made meanwhile, and keep a name changed meanwhile', async ({ page }) => {
      await page.goto(`/${language}/app/bots/${id}/search`)
      const queries = page.getByRole('group', { name: text.topic(1) }).getByLabel(text.queries)
      await page.request.patch(`/api/bots/${id}`, { data: { name: 'Renamed' } })

      await queries.fill('power cuts')
      await page.getByRole('button', { name: text.save, exact: true }).click()
      await expect(page.getByRole('status')).toHaveText(text.saved)
      const bot = await savedBot(page, id)
      // The new name is a version of its own, which the save of the page does not mind: it changes no setting (I-202)
      expect(bot).toMatchObject({ name: 'Renamed', version: 3 })

      await page.request.put(`/api/bots/${id}`, {
        data: { version: 3, configuration: { ...bot.configuration, itemLimit: 7 } }
      })
      await queries.fill('energy prices')
      await page.getByRole('button', { name: text.save, exact: true }).click()
      await expect(page.getByRole('alert').filter({ hasText: text.changedMeanwhile })).toBeVisible()
      expect((await savedBot(page, id)).configuration.include[0]?.queries).toEqual(['power cuts'])
    })
  })
}
