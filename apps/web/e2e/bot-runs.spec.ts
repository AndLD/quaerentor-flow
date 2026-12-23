import { expect, type Locator, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { deletedBy, makeBot, makePublishingBot, noOverflow, sentBy, withFailures } from './support/bots'

const RUNS = {
  uk: {
    without: 'Без чого пройшов запуск',
    failedSource: 'Джерело «broken» не спрацювало',
    leftOut: 'Постійний пункт «Курс: {rate}» пропущено',
    runs: 'Запуски й дописи',
    run: 'Запустити зараз',
    preview: 'Переглянути допис',
    previewed: 'Перегляд готовий',
    notSent: 'Не надіслано: це перегляд',
    published: 'Опубліковано',
    sent: 'Надіслано',
    takeDown: 'Видалити допис',
    yes: 'Так, видалити',
    deleted: 'Видалено з каналу',
    reached: 'До каналу дійшло повідомлень: 0 з 2.',
    rest: 'Надіслати решту',
    breakdown: 'Що сталося зі знахідками',
    total: 'Усі теми',
    showTopics: /^Показати підрахунки кожної теми/,
    hideTopics: 'Сховати підрахунки кожної теми',
    found: 'Знайдено',
    kept: 'Знахідки, що пройшли відбір',
    importance: 'важливість 4',
    title: 'Нова електростанція запрацювала',
    none: 'Запусків ще не було',
    pause: 'Призупинити',
    resume: 'Відновити',
    paused: /запускається лише вручну/,
    previewing: 'Перегляд допису цього бота ще пишеться. Дочекайтеся, коли він буде готовий.',
    skippedPress: 'Пропущено · «Запустити зараз»',
    started: 'Запуск розпочато.',
    statistics: 'Статистика',
    byChannel: 'По каналах',
    postsPublished: 'Опубліковано дописів',
    periods: ['Сьогодні', '7 днів', '30 днів'],
    sentOnce: 'опубліковано 1, знято 0'
  },
  en: {
    without: 'What the run went without',
    failedSource: 'The source “broken” failed',
    leftOut: 'The fixed item “Курс: {rate}” was left out',
    runs: 'Runs and posts',
    run: 'Run now',
    preview: 'Preview a post',
    previewed: 'Preview ready',
    notSent: 'Not sent: a preview',
    published: 'Published',
    sent: 'Sent',
    takeDown: 'Take the post down',
    yes: 'Yes, take it down',
    deleted: 'Taken down',
    reached: 'Messages that reached the channel: 0 of 2.',
    rest: 'Send the rest',
    breakdown: 'What became of the items',
    total: 'All topics',
    showTopics: /^Show the counts of each topic/,
    hideTopics: 'Hide the counts of each topic',
    found: 'Found',
    kept: 'Items that passed',
    importance: 'importance 4',
    title: 'A new power station has started working',
    none: 'No runs yet',
    pause: 'Pause',
    resume: 'Resume',
    paused: /runs only when you start it/,
    previewing: 'A preview of this bot is still being written. Wait for it to end.',
    skippedPress: 'Skipped · Run now',
    started: 'The run has started.',
    statistics: 'Statistics',
    byChannel: 'By channel',
    postsPublished: 'Posts published',
    periods: ['Today', '7 days', '30 days'],
    sentOnce: 'published 1, deleted 0'
  }
} as const

for (const language of ['uk', 'en'] as const) {
  const text = RUNS[language]
  /** The row of the published posts when each period counts that many (a row names its period beside each value). */
  const counted = (posts: number): RegExp =>
    new RegExp(`${text.postsPublished}${text.periods.map((period) => `\\s*${period}\\s*${String(posts)}`).join('')}$`)

  test.describe(`the runs of a bot in ${language}`, () => {
    test.beforeEach(async ({ page }) => {
      await signedInAccount(page, language)
    })

    test('run a paused bot by hand, which publishes and leaves it paused', async ({ page }) => {
      const { id, token } = await makePublishingBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('button', { name: text.pause, exact: true }).click()
      await expect(page.getByText(text.paused)).toBeVisible()

      await page.getByRole('button', { name: text.run }).click()

      await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)
      await page.reload()
      await expect(page.getByRole('button', { name: text.resume, exact: true })).toBeVisible()
      await expect(page.getByText(text.paused)).toBeVisible()
    })

    test('name the source that failed and the fixed item left out, each with why', async ({ page }) => {
      const { id, token } = await makePublishingBot(page, language)
      await withFailures(page, id)
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('button', { name: text.run }).click()
      await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)

      await page.getByRole('link', { name: text.runs }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.runs)
      await page.getByRole('listitem').getByRole('link').click()

      const without = page.getByRole('region', { name: text.without })
      await expect(without).toContainText(text.failedSource)
      await expect(without).toContainText(text.leftOut)
      await expect(without).toContainText('rates.invalid')
      await expect(page.locator('main')).not.toContainText('stub-key-of')
      await noOverflow(page)
    })

    test('show the breakdown of a run, and take its post down from the channel', async ({ page }) => {
      const { id, token } = await makePublishingBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('button', { name: text.run }).click()
      await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)

      await page.getByRole('link', { name: text.runs }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.runs)
      await page.getByRole('listitem').getByRole('link').click()

      const breakdown = page.getByRole('region', { name: text.breakdown })
      await breakdown.getByRole('button', { name: text.showTopics }).click()
      const topic = breakdown.getByRole('region', { name: 'Energy' })
      await expect(topic.locator('dl > div', { hasText: text.found })).toContainText('1')
      await page.getByRole('button', { name: text.kept }).click()
      await expect(page.getByRole('region', { name: text.kept })).toContainText(text.importance)
      const post = page.getByRole('region', { name: '@energy_channel' })
      await expect(post.getByText(text.sent, { exact: true })).toBeVisible()
      await expect(post).toContainText(text.title)
      await noOverflow(page)

      await page.getByRole('button', { name: text.takeDown }).click()
      await page.getByRole('button', { name: text.yes }).click()

      await expect.poll(() => deletedBy(page, token), { timeout: 20_000 }).toHaveLength(1)
      await expect(post.getByText(text.deleted, { exact: true })).toBeVisible({ timeout: 20_000 })
      await expect(page.getByRole('button', { name: text.takeDown })).toHaveCount(0)
    })

    test('add up the topics of a run in a total that is always open, and fold what passed', async ({ page }) => {
      const { id } = await makePublishingBot(page, language, 'Energy', undefined, 'Climate')
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('button', { name: text.run }).click()
      // The run is in the list once it has started, and its breakdown once the search is done
      const breakdown = page.getByRole('region', { name: text.breakdown })
      await expect(async () => {
        await page.goto(`/${language}/app/bots/${id}/runs`)
        await page.getByRole('listitem').getByRole('link').first().click({ timeout: 2_000 })
        await expect(breakdown.getByRole('region', { name: text.total })).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 30_000 })

      const found = (area: Locator): Promise<number> =>
        area
          .locator('dl > div', { hasText: text.found })
          .first()
          .innerText()
          .then((words) => Number(/\d+/.exec(words)?.[0]))
      const total = breakdown.getByRole('region', { name: text.total })
      await expect(total).toBeVisible()
      // The topics are behind a button; the total is the sum of their counts
      await expect(breakdown.getByRole('region', { name: 'Energy' })).toHaveCount(0)
      await breakdown.getByRole('button', { name: text.showTopics }).click()
      const [energy, climate] = [
        await found(breakdown.getByRole('region', { name: 'Energy' })),
        await found(breakdown.getByRole('region', { name: 'Climate' }))
      ]
      expect(await found(total)).toBe(energy + climate)
      await noOverflow(page)
      await breakdown.getByRole('button', { name: text.hideTopics }).click()
      await expect(breakdown.getByRole('region', { name: 'Energy' })).toHaveCount(0)

      // What passed is folded under its heading, which counts it
      const kept = page.getByRole('button', { name: text.kept })
      await expect(kept).toHaveAttribute('aria-expanded', 'false')
      await expect(page.getByRole('region', { name: text.kept }).getByRole('listitem')).toHaveCount(0)
      await kept.click()
      await expect(page.getByRole('region', { name: text.kept }).getByRole('listitem').first()).toBeVisible()
      await noOverflow(page)
    })

    test('send the rest of a post that went out in part, but never the message that got no answer', async ({
      page
    }) => {
      const photo = 'https://news.example/unanswered.png'
      const { id, token } = await makePublishingBot(page, language, 'Energy', photo)
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('button', { name: text.run }).click()
      await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(0)

      await page.getByRole('link', { name: text.runs }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.runs)
      await page.getByRole('listitem').getByRole('link').click()
      // The reloads below must not cut the opening of the run's page short
      await page.waitForURL(/\/runs\//)
      const post = page.getByRole('region', { name: '@energy_channel' })
      await expect(async () => {
        await page.reload()
        await expect(post).toContainText(text.reached, { timeout: 1000 })
        await expect(page.getByRole('button', { name: text.rest })).toBeVisible({ timeout: 1000 })
      }).toPass({ timeout: 20_000 })
      await noOverflow(page)

      await page.getByRole('button', { name: text.rest }).click()

      await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)
      await expect(page.getByRole('button', { name: text.rest })).toHaveCount(0, { timeout: 20_000 })
      expect((await sentBy(page, token))[0]).toContain(text.title)
    })

    test('preview a post, which reaches no channel and leaves its news to the next run', async ({ page }) => {
      const { id, token } = await makePublishingBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('button', { name: text.preview }).click()

      const post = page.getByRole('region', { name: '@energy_channel' })
      await expect(page.getByText(text.previewed, { exact: true })).toBeVisible({ timeout: 20_000 })
      await expect(post).toContainText(text.title)
      await expect(post.getByText(text.notSent, { exact: true })).toBeVisible()
      await noOverflow(page)
      expect(await sentBy(page, token)).toHaveLength(0)

      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('button', { name: text.run }).click()
      await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)
    })

    test('refuse a run now while a preview is writing, naming the preview by the button', async ({ page }) => {
      // A bot of the default group, which no runner of the specs takes: its preview stays unfinished
      const id = await makeBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('button', { name: text.preview }).click()
      await page.waitForURL(`**/app/bots/${id}/runs/*`)

      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('button', { name: text.run }).click()

      await expect(page.getByRole('alert').filter({ hasText: text.previewing })).toBeVisible()
      await expect(page.getByText(text.started)).toHaveCount(0)
      await noOverflow(page)

      // The list says which press was skipped, so that it is told from the preview
      await page.goto(`/${language}/app/bots/${id}/runs`)
      await expect(page.getByRole('listitem').filter({ hasText: text.skippedPress })).toHaveCount(1)
    })

    test('count the posts of a bot by period and channel', async ({ page }) => {
      const { id, token } = await makePublishingBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('button', { name: text.run }).click()
      await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)

      const statistics = page.getByRole('region', { name: text.statistics })
      const published = statistics.getByRole('row', { name: new RegExp(`^${text.postsPublished}`) })
      await expect(async () => {
        await page.goto(`/${language}/app/bots/${id}/runs`)
        await expect(published).toHaveText(counted(1), { timeout: 2_000 })
      }).toPass({ timeout: 20_000 })
      const channels = statistics.getByRole('table', { name: text.byChannel })
      await expect(channels).toContainText('@energy_channel')
      await expect(channels).toContainText(text.sentOnce)
      await noOverflow(page)
    })

    test('say so while a bot has no run, and find no page for a run that is not there', async ({ page }) => {
      const id = await makeBot(page, language)

      await page.goto(`/${language}/app/bots/${id}/runs`)
      await expect(page.getByText(text.none)).toBeVisible()
      // Nothing happened to its posts: zeros, and no table of channels
      const statistics = page.getByRole('region', { name: text.statistics })
      await expect(statistics.getByRole('row', { name: new RegExp(`^${text.postsPublished}`) })).toHaveText(counted(0))
      await expect(statistics.getByRole('table', { name: text.byChannel })).toHaveCount(0)
      await noOverflow(page)

      const missing = await page.goto(`/${language}/app/bots/${id}/runs/0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a`)
      expect(missing?.status()).toBe(404)
    })
  })
}
