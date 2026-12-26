import type { BotConfiguration } from '@quaerentor/contracts'
import { expect, type Page, test } from '@playwright/test'
import { createAccount, signedInAccount, signInThroughApi } from './support/account'
import { makeBot, noOverflow } from './support/bots'

// The history of a bot's versions (I-204): from a change of the settings to its row, one version opened, the older pages, and another user's bot.

const TEXT = {
  uk: {
    link: 'Версії налаштувань',
    first: 'Перша версія бота.',
    changed: 'Змінено: теги, розклад',
    maker: 'Зробили ви',
    unknown: 'Хто зробив, невідомо',
    version: (number: number): string => `Версія ${String(number)}`,
    before: 'Було',
    after: 'Стало',
    older: 'Старіші версії',
    all: 'Усі версії',
    time: 'Запуск о 06:30'
  },
  en: {
    link: 'Versions of the settings',
    first: 'The first version of the bot.',
    changed: 'Changed: the tags, the schedule',
    maker: 'Made by you',
    unknown: 'Who made it is not known',
    version: (number: number): string => `Version ${String(number)}`,
    before: 'Before',
    after: 'After',
    older: 'Older versions',
    all: 'All the versions',
    time: 'Runs at 06:30'
  },
  ru: {
    link: 'Версии настроек',
    first: 'Первая версия бота.',
    changed: 'Изменено: теги, расписание',
    maker: 'Сделали вы',
    unknown: 'Кто сделал, неизвестно',
    version: (number: number): string => `Версия ${String(number)}`,
    before: 'Было',
    after: 'Стало',
    older: 'Более старые версии',
    all: 'Все версии',
    time: 'Запуск в 06:30'
  }
} as const

interface SavedBot {
  readonly version: number
  readonly configuration: BotConfiguration
}

const savedBot = async (page: Page, id: string): Promise<SavedBot> =>
  (await (await page.request.get(`/api/bots/${id}`)).json()) as SavedBot

/** Saves the bot's settings with a change, as its user does; the next version. */
async function save(
  page: Page,
  id: string,
  change: (configuration: BotConfiguration) => BotConfiguration
): Promise<void> {
  const { version, configuration } = await savedBot(page, id)
  const response = await page.request.put(`/api/bots/${id}`, {
    data: { version, configuration: change(configuration) }
  })
  expect(response.ok()).toBe(true)
}

for (const language of ['uk', 'en', 'ru'] as const) {
  const text = TEXT[language]

  test.describe(`the versions of a bot in ${language}`, () => {
    let id: string

    test.beforeEach(async ({ page }) => {
      await signedInAccount(page, language)
      id = await makeBot(page, language)
    })

    test('are listed from the bot with what each changed, and each opens to what a place was and is', async ({
      page
    }) => {
      await save(page, id, (configuration) => ({ ...configuration, itemLimit: 12 }))
      await save(page, id, (configuration) => ({
        ...configuration,
        tags: ['news'],
        schedule: { times: ['06:30'] }
      }))

      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('link', { name: text.link }).click()

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.link)
      const rows = page.getByTestId('version-list').getByRole('listitem')
      await expect(rows).toHaveCount(3)
      await expect(rows.nth(0)).toContainText(text.version(3))
      await expect(rows.nth(0)).toContainText(text.changed)
      await expect(rows.nth(0)).toContainText(text.maker)
      await expect(rows.nth(1)).toContainText(text.version(2))
      await expect(rows.nth(2)).toContainText(text.first)
      await expect(rows.nth(2)).toContainText(text.unknown)
      await noOverflow(page)

      await page.getByRole('link', { name: text.version(3) }).click()
      const schedule = page.getByTestId('version-change-schedule')
      await expect(schedule).toContainText(text.before)
      await expect(schedule).toContainText(text.after)
      await expect(schedule).toContainText(text.time)
      await expect(page.getByTestId('version-change-tags')).toContainText('news')
      await noOverflow(page)

      await page.getByRole('link', { name: text.all }).click()
      await expect(page).toHaveURL(`/${language}/app/bots/${id}/versions`)
    })

    test('go on in pages, the newest first, and the last page ends in the first version', async ({ page }) => {
      for (let step = 1; step <= 24; step += 1) {
        await save(page, id, (configuration) => ({ ...configuration, itemLimit: 10 + step }))
      }

      await page.goto(`/${language}/app/bots/${id}/versions`)
      const rows = page.getByTestId('version-list').getByRole('listitem')
      await expect(rows).toHaveCount(20)
      await expect(rows.nth(0)).toContainText(text.version(25))
      await page.getByRole('link', { name: text.older }).click()

      await expect(page).toHaveURL(new RegExp(`/versions\\?after=6$`))
      await expect(rows).toHaveCount(5)
      await expect(rows.nth(4)).toContainText(text.first)
      await expect(page.getByRole('link', { name: text.older })).toHaveCount(0)
      await noOverflow(page)
    })

    test('are another user’s secret: they get nothing, and the settings that a test run takes from a draft are no version', async ({
      browser,
      page,
      request
    }) => {
      await save(page, id, (configuration) => ({ ...configuration, itemLimit: 12 }))
      const { version, configuration } = await savedBot(page, id)
      const drafted = await page.request.put(`/api/bots/${id}/draft`, {
        data: { version, configuration: { ...configuration, itemLimit: 44 } }
      })
      expect(drafted.ok()).toBe(true)
      await page.goto(`/${language}/app/bots/${id}/versions`)
      await expect(page.getByTestId('version-list').getByRole('listitem')).toHaveCount(2)

      const other = await browser.newContext()
      const there = await other.newPage()
      await signInThroughApi(there, await createAccount(request, language))
      expect((await there.request.get(`/api/bots/${id}/versions/2`)).status()).toBe(404)
      expect((await there.request.post(`/api/bots/${id}/versions/search`, { data: {} })).status()).toBe(404)
      expect((await there.goto(`/${language}/app/bots/${id}/versions`))?.status()).toBe(404)
      await other.close()
    })
  })
}
