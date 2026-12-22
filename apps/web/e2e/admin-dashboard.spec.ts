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
    save: 'Зберегти ліміти',
    saved: 'Збережено.',
    notFound: 'Сторінку не знайдено'
  },
  en: {
    title: 'Dashboard',
    services: 'The services',
    up: 'works',
    columns: ['Service', 'State'],
    failures: 'Failed runs',
    jobs: 'The failed jobs of the queues',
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
    save: 'Save the limits',
    saved: 'Saved.',
    notFound: 'Page not found'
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

      await expect(async () => {
        await page.goto(`/${language}/admin/dashboard`)
        await expect(page.getByRole('button', { name: `${text.retry} ${job}` })).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 30_000 })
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
      await expect(async () => {
        await page.reload()
        await expect(page.getByRole('button', { name: `${text.drop} ${job}` })).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 30_000 })
      await page.getByRole('button', { name: `${text.drop} ${job}` }).click()
      await page.getByRole('button', { name: `${text.confirm} ${job}` }).click()
      await expect(page.getByRole('button', { name: `${text.drop} ${job}` })).toHaveCount(0)
      await user.context().close()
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

      // The limits are saved as they are: the specs' test runs count against them
      const limits = page.getByRole('form', { name: text.limits })
      await limits.getByRole('button', { name: text.save }).click()
      await expect(limits.getByRole('status')).toHaveText(text.saved)
    })

    test('is not there for an admin without the permission', async ({ page }) => {
      await adminOf(page, language, ['users.view'])

      await page.goto(`/${language}/admin/dashboard`)

      await expect(page.getByRole('heading', { name: text.notFound })).toBeVisible()
      expect((await page.request.get('/api/admin/dashboard')).status()).toBe(403)
      expect((await page.request.get('/api/admin/service')).status()).toBe(403)
    })
  })
}
