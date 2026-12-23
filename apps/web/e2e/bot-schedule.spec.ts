import type { BotConfiguration } from '@quaerentor/contracts'
import { expect, type Page, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'

const SCHEDULE = {
  uk: {
    title: 'Розклад пошуку',
    time: (number: number): string => `Час ${String(number)}`,
    addTime: 'Додати час',
    timeZone: 'Часовий пояс',
    deletes: 'Видаляти старі дописи',
    days: 'Скільки днів допис лишається',
    close: 'Між запусками має бути не менше 2 годин, також і через північ.',
    daysLimit: 'Ваш тариф дозволяє не більше ніж 14 днів.',
    runLimit: 'Ваш тариф дозволяє 2 запуски',
    save: 'Зберегти',
    saved: 'Збережено. Діє з наступного запуску.'
  },
  en: {
    title: 'Search schedule',
    time: (number: number): string => `Time ${String(number)}`,
    addTime: 'Add a time',
    timeZone: 'Time zone',
    deletes: 'Delete old posts',
    days: 'Days a post stays',
    close: 'The runs must be at least 2 hours apart, over midnight too.',
    daysLimit: 'Your plan allows at most 14 days.',
    runLimit: 'Your plan allows 2 runs',
    save: 'Save',
    saved: 'Saved. The next run uses it.'
  }
} as const

interface SavedBot {
  readonly nextRunAt: string
  readonly version: number
  readonly configuration: BotConfiguration
}

async function savedBot(page: Page, id: string): Promise<SavedBot> {
  return (await (await page.request.get(`/api/bots/${id}`)).json()) as SavedBot
}

for (const language of ['uk', 'en'] as const) {
  const text = SCHEDULE[language]

  test.describe(`the schedule and the retention of a bot in ${language}`, () => {
    let id: string

    test.beforeEach(async ({ page }) => {
      await signedInAccount(page, language)
      id = await makeBot(page, language)
    })

    test('are opened from the bot and saved, and the next run follows the new time and time zone', async ({ page }) => {
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('link', { name: text.title }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)

      await page.getByLabel(text.time(1)).fill('18:15')
      await page.getByLabel(text.timeZone).selectOption('UTC')
      await page.getByLabel(text.deletes).click()
      await page.getByLabel(text.days).fill('7')
      await noOverflow(page)
      await page.getByRole('button', { name: text.save, exact: true }).click()

      await expect(page.getByRole('status')).toHaveText(text.saved)
      const { configuration, nextRunAt } = await savedBot(page, id)
      expect(configuration).toMatchObject({
        timeZone: 'UTC',
        schedule: { times: ['18:15'] },
        retention: { enabled: true, days: 7 }
      })
      expect(nextRunAt).toContain('T18:15:00')
      await page.reload()
      await expect(page.getByLabel(text.time(1))).toHaveValue('18:15')
      await expect(page.getByLabel(text.days)).toHaveValue('7')
    })

    test('refuse runs too close and a period past the plan, and warn of more runs than the plan allows', async ({
      page
    }) => {
      await page.goto(`/${language}/app/bots/${id}/schedule`)
      await page.getByRole('button', { name: text.addTime }).click()
      await page.getByLabel(text.time(2)).fill('10:00')

      await page.getByRole('button', { name: text.save, exact: true }).click()

      await expect(page.getByLabel(text.time(1))).toHaveAccessibleDescription(text.close)
      await page.getByLabel(text.time(2)).fill('13:00')
      await page.getByRole('button', { name: text.addTime }).click()
      await page.getByLabel(text.time(3)).fill('20:00')
      await expect(page.getByText(text.runLimit)).toBeVisible()

      await page.getByLabel(text.deletes).click()
      await page.getByLabel(text.days).fill('30')
      await page.getByRole('button', { name: text.save, exact: true }).click()
      await expect(page.getByLabel(text.days)).toHaveAccessibleDescription(text.daysLimit)
      expect((await savedBot(page, id)).version).toBe(1)
      await noOverflow(page)
    })
  })
}
