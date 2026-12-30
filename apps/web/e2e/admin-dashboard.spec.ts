import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { deadJob, failedRun, makePublishingBot, noOverflow } from './support/bots'
import { ADMIN_URL } from './support/ports'
import { expectTable } from './support/table'

// The dashboard of the admin area (task 13.7): a failed run and a dead letter shown, and the dead letter retried and dropped.

const TEXT = {
  uk: {
    title: 'Стан сервісу',
    services: 'Служби сервісу',
    up: 'працює',
    columns: ['Служба', 'Стан'],
    failures: 'Невдалі запуски',
    jobs: 'Невдалі завдання черг',
    queues: /^Черги/,
    queuesTable: 'Черги та їхні завдання',
    showAll: /^Показати всі \(\d+\)$/,
    showFewer: 'Показати лише 5 найновіших',
    retry: 'Повторити завдання',
    drop: 'Видалити завдання',
    confirm: 'Підтвердити видалення завдання',
    keys: 'Ключі та бот сервісу',
    used: 'Використано 2 з 2 запитів, лишилося 0',
    withdraw: (name: string) => `Вимкнути ${name}`,
    confirmWithdraw: (name: string) => `Підтвердити вимкнення ${name}`,
    withdrawn: 'Вимкнено адміністратором',
    restore: (name: string) => `Повернути ${name} в роботу`,
    limits: 'Ліміти тестового режиму',
    freeTests: 'Безкоштовні тести',
    save: 'Зберегти ліміти',
    saved: 'Збережено.',
    notFound: 'Сторінку не знайдено',
    usage: 'Використання ресурсів',
    spans: ['Година', 'Доба', '7 днів', '30 днів'],
    memory: /^Пам’ять сервера за /
  },
  en: {
    title: 'Dashboard',
    services: 'The services',
    up: 'works',
    columns: ['Service', 'State'],
    failures: 'Failed runs',
    jobs: 'The failed jobs of the queues',
    queues: /^Queues/,
    queuesTable: 'The queues and their jobs',
    showAll: /^Show all \d+$/,
    showFewer: 'Show only the newest 5',
    retry: 'Retry the job',
    drop: 'Drop the job',
    confirm: 'Confirm the drop of the job',
    keys: "The service's keys and bot",
    used: '2 of 2 requests used, 0 left',
    withdraw: (name: string) => `Take ${name} out of use`,
    confirmWithdraw: (name: string) => `Confirm taking ${name} out of use`,
    withdrawn: 'Out of use: withdrawn by an admin',
    restore: (name: string) => `Put ${name} back into use`,
    limits: 'Limits of the test mode',
    freeTests: 'Free tests',
    save: 'Save the limits',
    saved: 'Saved.',
    notFound: 'Page not found',
    usage: 'Use of resources',
    spans: ['Hour', 'Day', '7 days', '30 days'],
    memory: /^Memory of the server over /
  }
} as const satisfies Record<Language, object>

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the dashboard of the admin area in ${language}`, () => {
    test('shows the services, a failed run and a dead letter, which is retried and then dropped', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['dashboard.view', 'queues.manage'])
      const user = await (await browser.newContext()).newPage()
      await signedInAccount(user, language)
      const { id } = await makePublishingBot(user, language)
      const reason = `the model is down ${id}`
      await failedRun(user, id, reason)
      const job = `dead-${id}`
      await deadJob(user, job)
      // The specs make failed jobs side by side, so the page shows the newest five: the rest is opened where the job is not among them
      const opensJob = (button: string): Promise<void> =>
        expect(async () => {
          await page.goto(`/${language}/admin/dashboard`)
          const all = page.getByRole('button', { name: text.showAll })
          if (await all.isVisible()) await all.click()
          await expect(page.getByRole('button', { name: button })).toBeVisible({ timeout: 2_000 })
        }).toPass({ timeout: 30_000 })

      await opensJob(`${text.retry} ${job}`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await expectTable(page, text.services, text.columns)
      // A service's state is a circle named by its word
      await expect(
        page.getByRole('table', { name: text.services }).getByRole('img', { name: text.up }).first()
      ).toHaveText('🟢')
      await expect(page.getByRole('table', { name: text.failures }).getByText(reason)).toBeVisible()
      await noOverflow(page)

      // Tried again, the job fails again and comes back
      await page.getByRole('button', { name: `${text.retry} ${job}` }).click()
      await opensJob(`${text.drop} ${job}`)
      await page.getByRole('button', { name: `${text.drop} ${job}` }).click()
      await page.getByRole('button', { name: `${text.confirm} ${job}` }).click()
      await expect(page.getByRole('button', { name: `${text.drop} ${job}` })).toHaveCount(0)
      await user.context().close()
    })

    test('folds the table of the queues, which the keyboard opens and folds again', async ({ page }) => {
      await adminOf(page, language, ['dashboard.view'])
      await page.goto(`/${language}/admin/dashboard`)

      const button = page.getByRole('region', { name: text.queues }).getByRole('button')
      const table = page.getByRole('table', { name: text.queuesTable })
      await expect(button).toHaveAttribute('aria-expanded', 'false')
      await expect(table).toBeHidden()
      await noOverflow(page)

      await button.focus()
      await page.keyboard.press('Enter')
      await expect(button).toHaveAttribute('aria-expanded', 'true')
      await expect(table).toBeVisible()
      await noOverflow(page)

      await page.keyboard.press('Space')
      await expect(button).toHaveAttribute('aria-expanded', 'false')
      await expect(table).toBeHidden()
    })

    test('shows the newest five failed jobs, opens the rest and folds them again', async ({ page }) => {
      await adminOf(page, language, ['dashboard.view', 'queues.manage'])
      const id = `fold-${language}-${String(Date.now())}`
      const jobs = Array.from({ length: 6 }, (_, index) => `${id}-${String(index)}`)
      for (const job of jobs) await deadJob(page, job)

      const table = page.getByRole('table', { name: text.jobs })
      const open = page.getByRole('button', { name: text.showAll })
      await expect(async () => {
        await page.goto(`/${language}/admin/dashboard`)
        await expect(open).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 30_000 })
      // The header row and five jobs
      await expect(table.getByRole('row')).toHaveCount(6)
      await noOverflow(page)

      await open.click()
      expect(await table.getByRole('row').count()).toBeGreaterThan(6)
      // Whatever job the button opened is retried like the others, and the page still does not scroll sideways
      await expect(table.getByRole('button', { name: new RegExp(`^${text.retry} ${id}-`) })).not.toHaveCount(0)
      await noOverflow(page)

      await page.getByRole('button', { name: text.showFewer }).click()
      await expect(table.getByRole('row')).toHaveCount(6)
    })

    test('shows a spent key of the service, takes it out and puts it back, and saves the limits', async ({ page }) => {
      await adminOf(page, language, ['dashboard.view', 'defaults.manage'])
      const label = `spent-${language}-${String(Date.now())}`
      expect((await page.request.post(`${ADMIN_URL}/?spentKey=${label}`)).ok()).toBe(true)
      const name = `tavily: ${label}`

      await page.goto(`/${language}/admin/dashboard`)
      await expect(page.getByRole('heading', { name: text.keys })).toBeVisible()
      const key = page.getByRole('region', { name })
      await expect(key).toContainText(text.used)
      await expect(page.locator('body')).not.toContainText(`stub-${label}`)
      await noOverflow(page)

      await key.getByRole('button', { name: text.withdraw(name) }).click()
      await key.getByRole('button', { name: text.confirmWithdraw(name) }).click()
      await expect(key).toContainText(text.withdrawn)
      await key.getByRole('button', { name: text.restore(name) }).click()
      await expect(key).not.toContainText(text.withdrawn)

      // The limits of the test mode are on the page Defaults (I-241): the link leads to their section, and they are saved there as they are, since
      // the specs' test runs count against them
      await page.getByRole('link', { name: text.freeTests }).click()
      await expect(page).toHaveURL(/\/admin\/defaults#free-tests$/)
      await expect(page.getByRole('heading', { level: 2, name: text.freeTests })).toBeInViewport({ ratio: 1 })
      const limits = page.getByRole('form', { name: text.limits })
      await limits.getByRole('button', { name: text.save }).click()
      await expect(limits.getByRole('status')).toHaveText(text.saved)
    })

    test('charts the use of resources, takes new samples with no reload and shows each span', async ({ page }) => {
      test.setTimeout(90_000)
      await adminOf(page, language, ['dashboard.view'])
      await page.goto(`/${language}/admin/dashboard`)

      await expect(page.getByRole('heading', { name: text.usage })).toBeVisible()
      const charts = page.locator('[data-points]')
      const points = async (): Promise<number> => Number(await charts.getAttribute('data-points'))
      // The sampler of the API has taken a sample at its start, and takes one every 10 seconds
      await expect.poll(points, { timeout: 15_000 }).toBeGreaterThan(0)
      const chart = page.getByRole('img', { name: text.memory })
      await expect(chart).toBeVisible()
      await expect(chart).toHaveAccessibleName(/(Now|Зараз): /)
      await expect(page.locator('section[aria-label]').filter({ has: chart })).toContainText(/\d+ (MB|МБ) (of|із) /)
      await noOverflow(page)

      // A new sample arrives within 10 seconds, on the page that was not reloaded
      await page.evaluate(() => {
        Reflect.set(window, 'notReloaded', true)
      })
      const before = await points()
      await expect.poll(points, { timeout: 40_000 }).toBeGreaterThan(before)
      expect(await page.evaluate(() => Reflect.get(window, 'notReloaded') as unknown)).toBe(true)

      const spans = ['hour', 'day', 'week', 'month']
      for (const [index, name] of text.spans.entries()) {
        await page.getByRole('button', { name, exact: true }).click()
        await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true')
        await expect(charts).toHaveAttribute('data-span', spans[index] ?? '')
        await expect.poll(points, { timeout: 15_000 }).toBeGreaterThan(0)
        await expect(chart).toBeVisible()
        await noOverflow(page)
      }
    })

    test('is not there for an admin without the permission', async ({ page }) => {
      await adminOf(page, language, ['users.view'])

      await page.goto(`/${language}/admin/dashboard`)

      await expect(page.getByRole('heading', { name: text.notFound })).toBeVisible()
      expect((await page.request.get('/api/admin/dashboard')).status()).toBe(403)
      expect((await page.request.get('/api/admin/service')).status()).toBe(403)
      expect((await page.request.get('/api/admin/dashboard/usage/hour')).status()).toBe(403)
    })
  })
}
