import { expect, type Page, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import {
  askForReview,
  lapseReview,
  makePublishingBot,
  newestRun,
  noOverflow,
  type ReviewRulesBody,
  sentBy
} from './support/bots'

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
    expired: 'Не перевірено вчасно: допис відкинуто, він ніколи не був опублікований',
    decided: /уже опубліковано, відхилено або його час вийшов/,
    runState: { discarded: 'Відхилено', expired: 'Не перевірено вчасно' },
    mine: 'Мій власний заголовок',
    hours: 'Скільки допис чекає, годин',
    noExpiry: 'Без строку: допис чекає, доки я його не опублікую чи не відхилю',
    atEnd: 'Наприкінці очікування',
    publishItself: 'Опублікувати його самому',
    free: 'Звільнити новини відкинутого допису, щоб наступний запуск міг узяти їх знову',
    waitsSix: /Чекає 6 годин/,
    noEnd: /Строку в нього немає/,
    itemsFreed: /Новини відкинутого допису звільняються/,
    publishedAtEnd: 'Опубліковано само наприкінці очікування, не людиною',
    listAge: /Без строку: чекає вже/,
    bad: 'Введіть ціле число годин від 1 до 168.'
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
    expired: 'Not reviewed in time: it was dropped and never published',
    decided: /already/,
    runState: { discarded: 'Discarded', expired: 'Not reviewed in time' },
    mine: 'My own heading',
    hours: 'How long a post waits, hours',
    noExpiry: 'No expiry: a post waits until I publish or discard it',
    atEnd: 'At the end of the wait',
    publishItself: 'Publish it by itself',
    free: 'Free the items of a dropped post, so that a later run may take them again',
    waitsSix: /It waits 6 hours/,
    noEnd: /It has no expiry/,
    itemsFreed: /The items of a dropped post are freed/,
    publishedAtEnd: 'Published by itself at the end of its wait, not by a person',
    listAge: /No expiry: waiting for/,
    bad: 'Enter a whole number of hours from 1 to 168.'
  }
} as const

for (const language of ['uk', 'en'] as const) {
  const text = WORDS[language]

  test.describe(`the review before publishing in ${language}`, () => {
    test.beforeEach(async ({ page }) => {
      await signedInAccount(page, language)
    })

    /** Runs a bot that asks for a review, and opens the page of the post that waits. */
    async function waitingPost(
      page: Page,
      rules?: ReviewRulesBody
    ): Promise<{ botId: string; token: string; runId: string }> {
      const { id: botId, token } = await makePublishingBot(page, language)
      await askForReview(page, botId, rules)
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
      await page.getByRole('button', { name: text.save, exact: true }).click()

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

    test('set the wait on the schedule page: its time, no expiry, its end and the items, with no choice that does not fit', async ({
      page
    }) => {
      const { id } = await makePublishingBot(page, language)
      await page.goto(`/${language}/app/bots/${id}/${text.schedule}`)
      await page.getByLabel(text.review).check()

      await page.getByLabel(text.hours).fill('200')
      await page.getByRole('button', { name: text.save, exact: true }).click()
      await expect(page.getByLabel(text.hours)).toHaveAccessibleDescription(text.bad)
      await page.getByLabel(text.hours).fill('6')
      await page.getByLabel(text.free).check()
      await page.getByLabel(text.noExpiry).check()
      await expect(page.getByLabel(text.free)).toBeDisabled()
      await expect(page.getByLabel(text.atEnd)).toBeDisabled()
      await page.getByLabel(text.noExpiry).uncheck()
      await page.getByLabel(text.atEnd).selectOption({ label: text.publishItself })
      await expect(page.getByLabel(text.free)).toBeDisabled()
      await page.getByLabel(text.atEnd).selectOption('drop')
      await page.getByLabel(text.free).check()
      await noOverflow(page)
      await page.getByRole('button', { name: text.save, exact: true }).click()

      await expect(async () => {
        await page.reload()
        await expect(page.getByLabel(text.hours)).toHaveValue('6', { timeout: 1000 })
      }).toPass({ timeout: 15_000 })
      await expect(page.getByLabel(text.free)).toBeChecked()
      await expect(page.getByLabel(text.atEnd)).toHaveValue('drop')
      await noOverflow(page)
    })

    test('say on the page of a waiting post the rules it waits under', async ({ page }) => {
      await waitingPost(page, { waitHours: 6, noExpiry: false, atEnd: 'drop', freeItems: true })

      await expect(page.getByText(text.waitsSix)).toBeVisible()
      await expect(page.getByText(text.itemsFreed)).toBeVisible()
      await noOverflow(page)
    })

    test('say that a post with no expiry has none, and list it with its age on the bot’s page', async ({ page }) => {
      const { botId } = await waitingPost(page, { waitHours: 3, noExpiry: true, atEnd: 'drop', freeItems: false })

      await expect(page.getByText(text.noEnd)).toBeVisible()
      await noOverflow(page)
      await page.goto(`/${language}/app/bots/${botId}`)
      await expect(page.getByText(text.listAge)).toBeVisible()
      await noOverflow(page)
    })

    test('publish a post by itself at the end of its wait, once, and say it was not a person', async ({ page }) => {
      const { token, runId } = await waitingPost(page, {
        waitHours: 2,
        noExpiry: false,
        atEnd: 'publish',
        freeItems: false
      })
      await lapseReview(page, runId)

      await expect.poll(() => sentBy(page, token), { timeout: 60_000 }).toHaveLength(1)
      await expect(async () => {
        await page.reload()
        await expect(page.getByText(text.publishedAtEnd)).toBeVisible({ timeout: 1000 })
      }).toPass({ timeout: 40_000 })
      await expect(page.getByRole('button', { name: text.publish, exact: true })).toHaveCount(0)
      expect(await sentBy(page, token)).toHaveLength(1)
      await noOverflow(page)
    })
  })
}
