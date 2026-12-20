import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { makePublishingBot, noOverflow } from './support/bots'

const TEXT = {
  uk: {
    bell: 'Сповіщення',
    unread: 'Сповіщення, 3 непрочитані',
    failed: 'Запуск не вдався',
    also: ['Ваш API-ключ не працює', 'Джерело перестало працювати'],
    run: 'Запустити зараз',
    readAll: 'Позначити все прочитаним',
    none: 'Сповіщень ще немає.'
  },
  en: {
    bell: 'Notifications',
    unread: 'Notifications, 3 unread',
    failed: 'A run failed',
    also: ['Your API key is failing', 'A source stopped working'],
    run: 'Run now',
    readAll: 'Mark all read',
    none: 'No notifications yet.'
  }
} as const

for (const language of ['uk', 'en'] as const) {
  const text = TEXT[language]

  test.describe(`the notification centre in ${language}`, () => {
    test('tells of a failed run with a toast and the count, then lists it and marks all read', async ({ page }) => {
      await signedInAccount(page, language)
      // The stub of the search refuses a query that names an outage
      const { id } = await makePublishingBot(page, language, 'Energy outage')
      const live = page.waitForEvent('websocket', (socket) => socket.url().includes('/api/socket.io/'))
      await page.goto(`/${language}/app/bots/${id}`)
      await live
      await expect(page.getByRole('button', { name: text.bell, exact: true })).toBeVisible()

      await page.getByRole('button', { name: text.run }).click()

      const toast = page.getByRole('log').filter({ hasText: text.failed })
      await expect(toast).toContainText('Energy news', { timeout: 20_000 })
      const bell = page.getByRole('button', { name: text.unread })
      await expect(bell).toBeVisible()
      await noOverflow(page)

      await bell.click()
      const list = page.getByRole('dialog', { name: text.bell })
      // The search refuses the key, so the run fails and tells of the key and of its source too
      const failed = list.getByRole('listitem').filter({ hasText: text.failed })
      await expect(list.getByRole('listitem')).toHaveCount(3)
      // The bot's name, and why the run failed
      await expect(failed).toContainText('Energy news · ')
      for (const title of text.also) await expect(list.getByRole('listitem').filter({ hasText: title })).toHaveCount(1)
      await noOverflow(page)

      await list.getByRole('button', { name: text.readAll }).click()

      await expect(list.getByRole('button', { name: text.readAll })).toHaveCount(0)
      await expect(page.getByRole('button', { name: text.bell, exact: true })).toBeVisible()
      await page.reload()
      await page.getByRole('button', { name: text.bell, exact: true }).click()
      await expect(list.getByRole('listitem').filter({ hasText: text.failed })).toBeVisible()
    })

    test('is in the header of the admin area too', async ({ page }) => {
      await adminOf(page, language, ['dashboard.view'])
      await page.goto(`/${language}/admin`)

      await page.getByRole('button', { name: text.bell }).click()

      await expect(page.getByRole('dialog', { name: text.bell })).toBeVisible()
      await noOverflow(page)
    })
  })
}
