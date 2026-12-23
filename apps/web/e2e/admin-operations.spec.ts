import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { deadJob, makePublishingBot, noOverflow } from './support/bots'
import { expectTable } from './support/table'

// The queues and the runner groups of the admin area (task 13.12): the failed jobs of a queue tried again and dropped, one and all, and a bot
// moved from one runner group to another.

// The failed jobs of a queue that no other spec breaks (the writing one on the desktop, the runs' one on the phone, which run side by side)
// are all the specs of this file take and drop: one language after the other, so that they do not drop each other's
test.describe.configure({ mode: 'serial' })

const TEXT = {
  uk: {
    queuesTitle: 'Черги',
    queues: 'Черги сервісу',
    queueColumns: ['Черга', 'Чекає', 'Активні', 'Відкладені', 'Невдалі', 'Виконавці'],
    jobs: (queue: string) => `Невдалі завдання черги ${queue}`,
    retry: 'Повторити завдання',
    drop: 'Видалити завдання',
    confirmDrop: 'Підтвердити видалення завдання',
    retryAll: (queue: string) => `Повторити всі невдалі завдання черги ${queue}`,
    confirmRetryAll: (queue: string) => `Підтвердити повтор усіх невдалих завдань черги ${queue}`,
    dropAll: (queue: string) => `Видалити всі невдалі завдання черги ${queue}`,
    confirmDropAll: (queue: string) => `Підтвердити видалення всіх невдалих завдань черги ${queue}`,
    retried: /^\d+ завдан\S+ повторено\.$/,
    dropped: /^\d+ завдан\S+ видалено\.$/,
    runnersTitle: 'Групи виконавців',
    up: 'Виконавець бере її запуски',
    down: 'Жоден виконавець не бере її запусків',
    showBots: (group: string) => `Показати ботів групи ${group}`,
    botsOf: (group: string) => `Боти групи ${group}`,
    move: 'Перенести',
    moveTo: /^Група, в яку перенести бота /,
    waiting: 'Запуски активних ботів групи e2e-moved-uk чекають, доки не стартує виконавець цієї групи.',
    badGroup: 'Назва групи має малі літери, цифри й дефіси, не більше 32, і не починається з дефіса.',
    notFound: 'Сторінку не знайдено'
  },
  en: {
    queuesTitle: 'Queues',
    queues: 'The queues of the service',
    queueColumns: ['Queue', 'Waiting', 'Active', 'Delayed', 'Failed', 'Runners'],
    jobs: (queue: string) => `The failed jobs of ${queue}`,
    retry: 'Retry the job',
    drop: 'Drop the job',
    confirmDrop: 'Confirm the drop of the job',
    retryAll: (queue: string) => `Retry all the failed jobs of ${queue}`,
    confirmRetryAll: (queue: string) => `Confirm retrying all the failed jobs of ${queue}`,
    dropAll: (queue: string) => `Drop all the failed jobs of ${queue}`,
    confirmDropAll: (queue: string) => `Confirm dropping all the failed jobs of ${queue}`,
    retried: /^\d+ jobs? tried again\.$/,
    dropped: /^\d+ jobs? dropped\.$/,
    runnersTitle: 'Runner groups',
    up: 'A runner takes its runs',
    down: 'No runner takes its runs',
    showBots: (group: string) => `Show the bots of ${group}`,
    botsOf: (group: string) => `The bots of the group ${group}`,
    move: 'Move',
    moveTo: /^The group to move /,
    waiting: 'The runs of the active bots of e2e-moved-en wait until a runner of this group starts.',
    badGroup:
      'A group’s name has lower-case letters, digits and hyphens, at most 32, and does not start with a hyphen.',
    notFound: 'Page not found'
  }
} as const satisfies Record<Language, object>

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the queues of the admin area in ${language}`, () => {
    test('lists the failed jobs of a queue, tries one and all of them again and drops one and all of them', async ({
      browser,
      page
    }) => {
      // Each project breaks a queue of its own, which no other spec breaks: the two run side by side
      const stage = test.info().project.name === 'phone' ? 'runs' : 'writing'
      const queue = `web-e2e.${stage}`
      await adminOf(page, language, ['queues.manage'])
      // A bot in the specs' runner group makes its queues known to the page
      const user = await (await browser.newContext()).newPage()
      await signedInAccount(user, language)
      await makePublishingBot(user, language)
      const stamp = `${language}-${String(Date.now())}`
      const ids = ['one', 'two', 'three'].map((name) => `ops-${name}-${stamp}`)
      for (const id of ids) await deadJob(page, id, stage)
      const table = page.getByRole('table', { name: text.jobs(queue) })

      // The jobs fail in the runner, so the page is asked again until all of them are there
      await expect(async () => {
        await page.goto(`/${language}/admin/queues`)
        for (const id of ids) await expect(table.getByText(id, { exact: true })).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 30_000 })
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.queuesTitle)
      await expectTable(page, text.queues, text.queueColumns)
      await noOverflow(page)

      // One job dropped, as on the dashboard
      const [first, second] = ids
      await page.getByRole('button', { name: `${text.drop} ${first ?? ''}` }).click()
      await page.getByRole('button', { name: `${text.confirmDrop} ${first ?? ''}` }).click()
      await expect(table.getByText(first ?? '', { exact: true })).toHaveCount(0)
      await expect(table.getByText(second ?? '', { exact: true })).toBeVisible()

      // All of them tried again: the second press says how many, and the jobs fail again and stay
      await page.getByRole('button', { name: text.retryAll(queue) }).click()
      await page.getByRole('button', { name: text.confirmRetryAll(queue) }).click()
      await expect(page.getByRole('status').filter({ hasText: text.retried })).toBeVisible()
      await expect(async () => {
        await page.goto(`/${language}/admin/queues`)
        await expect(table.getByText(second ?? '', { exact: true })).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 30_000 })

      // All of them dropped: the first press asks again, and the table is gone with its jobs
      await page.getByRole('button', { name: text.dropAll(queue) }).click()
      await expect(page.getByRole('button', { name: text.confirmDropAll(queue) })).toBeVisible()
      await page.getByRole('button', { name: text.confirmDropAll(queue) }).click()
      await expect(page.getByRole('status').filter({ hasText: text.dropped })).toBeVisible()
      await expect(table).toHaveCount(0)
      await noOverflow(page)
      await user.context().close()
    })

    test('is not there for an admin without queues.manage', async ({ page }) => {
      await adminOf(page, language, ['runners.manage'])

      await page.goto(`/${language}/admin/queues`)

      await expect(page.getByRole('heading', { name: text.notFound })).toBeVisible()
      expect((await page.request.get('/api/admin/queues')).status()).toBe(403)
      expect(
        (await page.request.post('/api/admin/queues/drop-all', { data: { queue: 'web-e2e.writing' } })).status()
      ).toBe(403)
    })
  })

  test.describe(`the runner groups of the admin area in ${language}`, () => {
    test('shows a group with its runner up, finds a bot among its bots and moves it to a group with no runner', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['runners.manage', 'users.view'])
      const user = await (await browser.newContext()).newPage()
      await signedInAccount(user, language)
      const email = ((await (await user.request.get('/api/account')).json()) as { email: string }).email
      await makePublishingBot(user, language)
      const target = `e2e-moved-${language}`

      await page.goto(`/${language}/admin/runners`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.runnersTitle)
      const group = page.getByRole('region', { name: /web-e2e$/ })
      await expect(group.getByRole('img', { name: text.up })).toHaveText('🟢')
      await expectTable(page, language === 'uk' ? 'Черги групи web-e2e' : 'The queues of the group web-e2e', [
        language === 'uk' ? 'Черга' : 'Queue',
        language === 'uk' ? 'Чекає' : 'Waiting',
        language === 'uk' ? 'Активні' : 'Active',
        language === 'uk' ? 'Невдалі' : 'Failed',
        language === 'uk' ? 'Виконавці' : 'Runners'
      ])
      await noOverflow(page)

      // The bots of the group, a page at a time, until the owner's is there: the specs make bots side by side
      await group.getByRole('button', { name: text.showBots('web-e2e') }).click()
      const bots = group.getByRole('table', { name: text.botsOf('web-e2e') })
      const mine = bots.getByRole('row').filter({ hasText: email })
      const more = group.getByRole('button', { name: /^(Show more|Показати ще)$/ })
      await expect(bots).toBeVisible()
      await expect(async () => {
        if ((await mine.count()) === 0 && (await more.isVisible())) await more.click()
        await expect(mine).toHaveCount(1, { timeout: 2_000 })
      }).toPass({ timeout: 30_000 })
      await noOverflow(page)

      // A name that is no group's is refused before anything is sent; a good one moves the bot at once
      await mine.getByLabel(text.moveTo).fill('Not.A.Group')
      await mine.getByRole('button', { name: text.move }).click()
      await expect(mine.getByText(text.badGroup)).toBeVisible()
      await mine.getByLabel(text.moveTo).fill(target)
      await mine.getByRole('button', { name: text.move }).click()
      await expect(mine).toHaveCount(0)

      // The new group has no runner: it is told so, with its bot waiting
      await page.goto(`/${language}/admin/runners`)
      const moved = page.getByRole('region', { name: new RegExp(`${target}$`) })
      await expect(moved.getByRole('img', { name: text.down })).toHaveText('🔴')
      await expect(moved.getByText(text.waiting)).toBeVisible()
      await moved.getByRole('button', { name: text.showBots(target) }).click()
      await expect(moved.getByRole('table', { name: text.botsOf(target) }).getByText(email)).toBeVisible()
      await noOverflow(page)
      await user.context().close()
    })

    test('is not there for an admin without runners.manage', async ({ page }) => {
      await adminOf(page, language, ['queues.manage'])

      await page.goto(`/${language}/admin/runners`)

      await expect(page.getByRole('heading', { name: text.notFound })).toBeVisible()
      expect((await page.request.get('/api/admin/runners')).status()).toBe(403)
      expect((await page.request.post('/api/admin/runners/web-e2e/bots/search', { data: {} })).status()).toBe(403)
    })
  })
}
