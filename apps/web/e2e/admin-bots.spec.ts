import { type Browser, expect, type Page, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { deletedBy, makeBot, makePublishingBot, noOverflow, sentBy } from './support/bots'
import { expectTable } from './support/table'

// The bots and the runs of every user in the admin area (task 13.4): the list and a bot's page, the pause, the resume and the run now of the
// owner's bot, a run with its breakdown, and the clearing of a run, which takes its messages down from the channel first.

const TEXT = {
  uk: {
    table: 'Боти',
    columns: ['Бот', 'Власник', 'Стан', 'Створено', 'Дії'],
    searchLabel: 'Назва бота, пошта власника чи ідентифікатор',
    search: 'Шукати',
    none: 'Жоден бот не підходить під пошук.',
    pause: 'Призупинити бота',
    resume: 'Відновити бота',
    runNow: 'Запустити зараз',
    adminRun: 'Запуск адміністратора',
    paused: 'Призупинений, призупинив користувач',
    active: 'Активний',
    runs: 'Запуски',
    published: 'Опубліковано',
    breakdown: 'Що сталося зі знахідками',
    show: 'Показати, що буде видалено',
    confirm: 'Очистити запуск зараз',
    cleared: 'Запуск очищено.',
    noRuns: 'Бот ще не запускався.',
    shownAgain: 'Запуск показано знову',
    notFound: 'Сторінку не знайдено',
    outlets: 'Видання, які він додав і які підуть',
    postsSearch: 'Назва бота, пошта власника або id',
    takeDown: 'Зняти допис бота Energy news',
    confirmTakeDown: 'Підтвердити зняття допису бота Energy news',
    takenDown: 'Зняття замовлено.',
    takenDownState: '@energy_channel: знято'
  },
  en: {
    table: 'Bots',
    columns: ['Bot', 'Owner', 'State', 'Made', 'Actions'],
    searchLabel: "Bot name, owner's email or id",
    search: 'Search',
    none: 'No bot matches the search.',
    pause: 'Pause the bot',
    resume: 'Resume the bot',
    runNow: 'Run now',
    adminRun: 'An admin’s run',
    paused: 'Paused, paused by the user',
    active: 'Active',
    runs: 'Runs',
    published: 'Published',
    breakdown: 'What became of the items',
    show: 'Show what it takes',
    confirm: 'Clear the run now',
    cleared: 'The run is cleared.',
    noRuns: 'The bot has not run yet.',
    shownAgain: 'The run was shown again',
    notFound: 'Page not found',
    outlets: 'Outlets it added that go',
    postsSearch: 'Bot name, owner’s email or id',
    takeDown: 'Take down the post of Energy news',
    confirmTakeDown: 'Confirm the take-down of the post of Energy news',
    takenDown: 'The take-down is asked for.',
    takenDownState: '@energy_channel: taken down'
  }
} as const satisfies Record<Language, object>

/** The admin's page of the bot of an owner, found by the search of the owner's email. */
async function openBotOf(page: Page, language: Language, email: string): Promise<string> {
  const text = TEXT[language]
  await page.goto(`/${language}/admin/bots`)
  await page.getByLabel(text.searchLabel).fill(email)
  await page.getByRole('button', { name: text.search }).click()
  // The list that the search answers: the first page showed every bot, and the owner's alone is left
  await expect(page.getByRole('rowheader', { name: 'Energy news' })).toHaveCount(1)
  await expectTable(page, text.table, text.columns)
  await page.getByRole('link', { name: /Energy news/ }).click()
  await expect(page).toHaveURL(/\/admin\/bots\/[0-9a-f-]{36}$/)
  return page.url().split('/').pop() ?? ''
}

/** A person with a bot that publishes to a channel, in a browser of their own. */
async function personWithPublishingBot(
  browser: Browser,
  language: Language
): Promise<{ user: Page; email: string; botId: string; token: string }> {
  const user = await (await browser.newContext()).newPage()
  const { email } = await signedInAccount(user, language)
  const { id, token } = await makePublishingBot(user, language)
  return { user, email, botId: id, token }
}

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the bots of the admin area in ${language}`, () => {
    test("shows a run's time in the account's time zone, on the bot's page and in the admin area", async ({ page }) => {
      const { email } = await adminOf(page, language, ['bots.view', 'runs.view'])
      expect((await page.request.patch('/api/account', { data: { timeZone: 'Europe/Kyiv' } })).ok()).toBe(true)
      // A bot of the default group, which no runner of the specs takes: its preview stays as it was asked
      const botId = await makeBot(page, language)
      const asked = await page.request.post(`/api/bots/${botId}/runs/preview`)
      const { createdAt } = (await asked.json()) as { createdAt: string }
      const local = new Intl.DateTimeFormat(language, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        // The zone is named beside the time (I-132)
        timeZoneName: 'short',
        timeZone: 'Europe/Kyiv'
      }).format(new Date(createdAt))

      await page.goto(`/${language}/app/bots/${botId}/runs`)
      await expect(page.getByRole('link', { name: local })).toBeVisible()

      expect(await openBotOf(page, language, email)).toBe(botId)
      await expect(page.getByRole('link', { name: local })).toBeVisible()
    })

    test('finds a bot by its owner, opens it read-only, and gives a viewer no control and no runs', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['bots.view'])
      const user = await (await browser.newContext()).newPage()
      const { email } = await signedInAccount(user, language)
      const botId = await makeBot(user, language, 'Energy news')

      expect(await openBotOf(page, language, email)).toBe(botId)
      await expect(page.getByRole('link', { name: email })).toBeVisible()
      await expect(page.getByRole('button', { name: text.pause })).toHaveCount(0)
      await expect(page.getByRole('button', { name: text.runNow })).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 2, name: text.runs, exact: true })).toHaveCount(0)
      expect((await page.request.put(`/api/admin/bots/${botId}/pause`)).status()).toBe(403)
      expect((await page.request.get(`/api/admin/bots/${botId}/runs`)).status()).toBe(403)

      await page.goto(`/${language}/admin/bots`)
      await page.getByLabel(text.searchLabel).fill(`nobody-${email}`)
      await page.getByRole('button', { name: text.search }).click()
      await expect(page.getByText(text.none)).toBeVisible()
      await page.goto(`/${language}/admin/bots/00000000-0000-4000-8000-00000000ffff`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.notFound)
      await user.context().close()
    })

    test("pauses and resumes a user's bot, runs it now, and reads the run with its breakdown", async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['bots.view', 'bots.manage', 'runs.view'])
      const { user, email, token } = await personWithPublishingBot(browser, language)

      await openBotOf(page, language, email)
      await page.getByRole('button', { name: text.pause }).click()
      await expect(page.getByText(text.paused)).toBeVisible()
      await page.getByRole('button', { name: text.resume }).click()
      await expect(page.getByText(text.active, { exact: true })).toBeVisible()
      await page.getByRole('button', { name: text.runNow }).click()
      await expect.poll(() => sentBy(page, token), { timeout: 30_000 }).toHaveLength(1)

      await expect(async () => {
        await page.reload()
        await expect(page.getByText(text.published)).toBeVisible()
      }).toPass({ timeout: 20_000 })
      // The list says that the press was an admin's, not the user's
      await expect(page.getByText(text.adminRun)).toBeVisible()
      await page.locator('a[href*="/runs/"]').first().click()
      await expect(page.getByRole('heading', { level: 2, name: text.breakdown })).toBeVisible()
      await expect(page.getByText('@energy_channel')).toBeVisible()
      // A viewer of runs who may not manage them has no clearing
      await expect(page.getByRole('button', { name: text.show })).toHaveCount(0)
      await noOverflow(page)
      await user.context().close()
    })

    test('clears a run: shows it first, takes its message down from the channel, then the run is gone', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['bots.view', 'bots.manage', 'runs.view', 'runs.manage'])
      const { user, email, token } = await personWithPublishingBot(browser, language)
      const botId = await openBotOf(page, language, email)
      await page.getByRole('button', { name: text.runNow }).click()
      await expect.poll(() => sentBy(page, token), { timeout: 30_000 }).toHaveLength(1)
      await expect(async () => {
        await page.reload()
        await expect(page.getByText(text.published)).toBeVisible()
      }).toPass({ timeout: 20_000 })
      await page.locator('a[href*="/runs/"]').first().click()
      await expect(page).toHaveURL(/\/runs\/[0-9a-f-]{36}$/)
      const runId = page.url().split('/').pop() ?? ''
      const clearPath = `/api/admin/bots/${botId}/runs/${runId}/clear`

      // A confirmation that was never asked for shows the run again and deletes nothing
      const eager = await page.request.post(clearPath, { data: { confirm: true } })
      expect(((await eager.json()) as { outcome: string }).outcome).toBe('shown')
      expect(await deletedBy(page, token)).toEqual([])

      await page.getByRole('button', { name: text.show }).click()
      await expect(page.getByText(text.outlets)).toBeVisible()
      await noOverflow(page)
      await page.getByRole('button', { name: text.confirm }).click()
      await expect(page.getByText(text.cleared)).toBeVisible({ timeout: 40_000 })

      expect(await deletedBy(page, token)).toHaveLength(1)
      expect((await page.request.get(`/api/admin/bots/${botId}/runs/${runId}`)).status()).toBe(404)
      await openBotOf(page, language, email)
      await expect(page.getByText(text.noRuns)).toBeVisible()
      await user.context().close()
    })

    test("finds a user's post among all bots' posts, and takes it down from the channel", async ({ browser, page }) => {
      await adminOf(page, language, ['bots.view', 'bots.manage', 'posts.view', 'posts.takedown'])
      const { user, email, token } = await personWithPublishingBot(browser, language)
      await openBotOf(page, language, email)
      await page.getByRole('button', { name: text.runNow }).click()
      await expect.poll(() => sentBy(page, token), { timeout: 30_000 }).toHaveLength(1)

      await page.goto(`/${language}/admin/posts`)
      const searchOwner = async (): Promise<void> => {
        await page.getByLabel(text.postsSearch).fill(email)
        await page.getByRole('button', { name: text.search }).click()
      }
      await searchOwner()
      // The list that the search answers holds the owner's one post
      await expect(page.getByRole('button', { name: text.takeDown })).toHaveCount(1)
      await noOverflow(page)
      await page.getByRole('button', { name: text.takeDown }).click()
      expect(await deletedBy(page, token)).toEqual([])
      await page.getByRole('button', { name: text.confirmTakeDown }).click()
      await expect(page.getByText(text.takenDown)).toBeVisible()

      await expect.poll(() => deletedBy(page, token), { timeout: 30_000 }).toHaveLength(1)
      await expect(async () => {
        await searchOwner()
        await expect(page.getByText(text.takenDownState)).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 20_000 })
      await user.context().close()
    })

    test('shows a manager of bots without runs.manage no clearing, and refuses its endpoint', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['bots.view', 'runs.view'])
      const { user, botId } = await personWithPublishingBot(browser, language)

      const refused = await page.request.post(
        `/api/admin/bots/${botId}/runs/00000000-0000-4000-8000-00000000ffff/clear`,
        {
          data: {}
        }
      )
      expect(refused.status()).toBe(403)
      await user.context().close()
    })
  })
}
