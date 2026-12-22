import { expect, type Page, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { askForReview, lapseReview, makePublishingBot, newestRun, noOverflow, sentBy } from './support/bots'

const WORDS = {
  uk: {
    schedule: 'schedule',
    review: 'Чекати на мою перевірку перед публікацією',
    save: 'Зберегти',
    run: 'Запустити зараз',
    waiting: 'Допис чекає на вашу перевірку',
    open: 'Змінити текст допису для @energy_channel',
    line: 'Частина 1, рядок 1',
    publish: 'Опублікувати',
    yesPublish: 'Так, опублікувати',
    discard: 'Відхилити',
    yesDiscard: 'Так, відхилити',
    youPublished: /Ви опублікували його/,
    youDiscarded: /Ви відхилили його/,
    edited: 'Змінений перед публікацією',
    unchanged: 'Опублікований, як був написаний',
    expired: /не опубліковано/,
    decided: /уже опубліковано, відхилено або його час вийшов/,
    runState: { discarded: 'Відхилено', expired: 'Не перевірено вчасно' },
    mine: 'Мій власний заголовок'
  },
  en: {
    schedule: 'schedule',
    review: 'Wait for my review before publishing',
    save: 'Save',
    run: 'Run now',
    waiting: 'A post waits for your review',
    open: 'Change the text of @energy_channel',
    line: 'Part 1, line 1',
    publish: 'Publish',
    yesPublish: 'Yes, publish it',
    discard: 'Discard',
    yesDiscard: 'Yes, discard it',
    youPublished: /You published it/,
    youDiscarded: /You discarded it/,
    edited: 'Changed before it was published',
    unchanged: 'Published as it was written',
    expired: /never published/,
    decided: /already/,
    runState: { discarded: 'Discarded', expired: 'Not reviewed in time' },
    mine: 'My own heading'
  }
} as const

for (const language of ['uk', 'en'] as const) {
  const text = WORDS[language]

  test.describe(`the review before publishing in ${language}`, () => {
    test.beforeEach(async ({ page }) => {
      await signedInAccount(page, language)
    })

    /** Runs a bot that asks for a review, and opens the page of the post that waits. */
    async function waitingPost(page: Page): Promise<{ botId: string; token: string; runId: string }> {
      const { id: botId, token } = await makePublishingBot(page, language)
      await askForReview(page, botId)
      await page.goto(`/${language}/app/bots/${botId}`)
      await page.getByRole('button', { name: text.run }).click()
      // The run waits for its user on the bot's own page
      await expect(async () => {
        await page.reload()
        await expect(page.getByRole('heading', { name: text.waiting })).toBeVisible({ timeout: 1000 })
      }).toPass({ timeout: 40_000 })
      await page.getByRole('region', { name: text.waiting }).getByRole('link').click()
      const { id: runId } = await newestRun(page, botId)
      await expect(page.getByRole('region', { name: '@energy_channel' })).toBeVisible()
      expect(await sentBy(page, token)).toEqual([])
      return { botId, token, runId }
    }

    test('switch the review on among the settings of the schedule', async ({ page }) => {
      const { id } = await makePublishingBot(page, language)
      await page.goto(`/${language}/app/bots/${id}/${text.schedule}`)

      await page.getByLabel(text.review).check()
      await page.getByRole('button', { name: text.save }).click()

      await expect(async () => {
        await page.reload()
        await expect(page.getByLabel(text.review)).toBeChecked({ timeout: 1000 })
      }).toPass({ timeout: 15_000 })
      await noOverflow(page)
    })

    test('change the title of a post that waits, publish it, and see that it was changed', async ({ page }) => {
      const { token } = await waitingPost(page)
      await noOverflow(page)

      await page.getByText(text.open).click()
      await page.getByLabel(text.line, { exact: true }).fill(`<b>${text.mine}</b>`)
      await expect(page.getByRole('region', { name: '@energy_channel' })).toContainText(text.mine)
      await noOverflow(page)
      await page.getByRole('button', { name: text.publish, exact: true }).click()
      await page.getByRole('button', { name: text.yesPublish }).click()

      await expect.poll(() => sentBy(page, token), { timeout: 30_000 }).toHaveLength(1)
      expect((await sentBy(page, token))[0]).toContain(`<b>${text.mine}</b>`)
      await page.reload()
      await expect(page.getByText(text.youPublished)).toBeVisible()
      await expect(page.getByText(text.edited)).toBeVisible()
      await expect(page.getByRole('button', { name: text.publish, exact: true })).toHaveCount(0)
      await noOverflow(page)
    })

    test('publish a post as it was written, once', async ({ page }) => {
      const { token } = await waitingPost(page)

      await page.getByRole('button', { name: text.publish, exact: true }).click()
      await page.getByRole('button', { name: text.yesPublish }).click()

      await expect.poll(() => sentBy(page, token), { timeout: 30_000 }).toHaveLength(1)
      await page.reload()
      await expect(page.getByText(text.youPublished)).toBeVisible()
      await expect(page.getByText(text.unchanged)).toBeVisible()
      expect(await sentBy(page, token)).toHaveLength(1)
      await noOverflow(page)
    })

    test('discard a post, which goes to no channel', async ({ page }) => {
      const { token, botId } = await waitingPost(page)

      await page.getByRole('button', { name: text.discard, exact: true }).click()
      await page.getByRole('button', { name: text.yesDiscard }).click()

      // The card's own "discarded" notice is not waited for: the page refreshes at once and swaps the card for the run's posts, so the notice
      // is on screen for a moment that a poll can miss (I-149). The state the swap shows is what stays, and it is what is waited for
      await expect(page.getByText(text.youDiscarded)).toBeVisible()
      await page.reload()
      await expect(page.getByText(text.youDiscarded)).toBeVisible()
      await expect(page.getByRole('button', { name: text.publish, exact: true })).toHaveCount(0)
      expect(await sentBy(page, token)).toEqual([])
      await page.goto(`/${language}/app/bots/${botId}/runs`)
      await expect(page.getByRole('listitem')).toContainText(text.runState.discarded)
      await noOverflow(page)
    })

    test('say that a post expired meanwhile, change nothing, and show it as expired', async ({ page }) => {
      const { token, runId } = await waitingPost(page)
      await lapseReview(page, runId)

      await page.getByRole('button', { name: text.publish, exact: true }).click()
      await page.getByRole('button', { name: text.yesPublish }).click()

      await expect(page.getByRole('alert').filter({ hasText: text.decided })).toBeVisible()
      await expect(async () => {
        await page.reload()
        await expect(page.getByText(text.expired)).toBeVisible({ timeout: 1000 })
      }).toPass({ timeout: 40_000 })
      await expect(page.getByRole('button', { name: text.publish, exact: true })).toHaveCount(0)
      expect(await sentBy(page, token)).toEqual([])
      await noOverflow(page)
    })
  })
}
