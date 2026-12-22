import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { makePublishingBot, noOverflow } from './support/bots'

const TEXT = {
  uk: {
    title: 'Налаштування сповіщень',
    bell: 'Сповіщення',
    group: (name: string, channel: string) => `${name}: ${channel}`,
    runs: 'Боти й запуски',
    account: 'Обліковий запис',
    security: 'Безпека',
    keys: 'Ключі й джерела',
    waits: 'Допис чекає на вашу перевірку',
    admin: 'Для адмінів',
    website: 'Сайт',
    email: 'Пошта',
    telegram: 'Telegram',
    reminder: 'Нагадування в Telegram завершити налаштування',
    always: 'Завжди ввімкнено',
    blocked: 'Ваш обліковий запис заблоковано',
    failed: 'Запуск не вдався',
    key: 'Ваш API-ключ не працює',
    run: 'Запустити зараз',
    link: 'Обрати, про що повідомляти',
    settingsLink: 'Налаштування сповіщень',
    notSent: 'Листи ще не надсилаються',
    stop: 'Припинити листи',
    brokenLink: 'Це посилання не діє',
    emails: 'Листи',
    noEmails: 'Листів ще не надсилали.'
  },
  en: {
    title: 'Notification settings',
    bell: 'Notifications',
    group: (name: string, channel: string) => `${name}: ${channel}`,
    runs: 'Bots and runs',
    account: 'Account',
    security: 'Security',
    keys: 'Keys and sources',
    waits: 'A post waits for your review',
    admin: 'For the admins',
    website: 'Website',
    email: 'Email',
    telegram: 'Telegram',
    reminder: 'A reminder in Telegram to finish your setup',
    always: 'Always on',
    blocked: 'Your account is blocked',
    failed: 'A run failed',
    key: 'Your API key is failing',
    run: 'Run now',
    link: 'Choose what to be told',
    settingsLink: 'Notification settings',
    notSent: 'Emails are not sent yet',
    stop: 'Stop the emails',
    brokenLink: 'This link does not work',
    emails: 'Emails',
    noEmails: 'No emails sent yet.'
  }
} as const

for (const language of ['uk', 'en'] as const) {
  const text = TEXT[language]

  test.describe(`the notification settings in ${language}`, () => {
    test('keep a choice, lock what cannot be switched off, and fit the screen', async ({ page }) => {
      await signedInAccount(page, language)
      await page.goto(`/${language}/app/settings`)
      await page.getByRole('link', { name: text.link }).click()
      await expect(page.getByRole('heading', { level: 1, name: text.title })).toBeVisible()
      // A user who is not an admin has not the admins' group
      await expect(page.getByRole('heading', { level: 2, name: text.admin })).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 2, name: text.security })).toBeVisible()
      await expect(page.getByText(text.always).first()).toBeVisible()
      await noOverflow(page)

      const accountApp = page.getByRole('checkbox', { name: text.group(text.account, text.website) })
      await expect(accountApp).toBeChecked()
      await accountApp.click()
      await expect(accountApp).not.toBeChecked()
      await expect(page.getByRole('checkbox', { name: text.group(text.account, text.email) })).toBeChecked()
      // What cannot be switched off stays on, in a group that is off
      await page.getByRole('region', { name: text.account }).locator('summary').click()
      await expect(page.getByRole('checkbox', { name: new RegExp(`^${text.blocked}: `) }).first()).toBeDisabled()
      await noOverflow(page)

      await page.reload()
      await expect(page.getByRole('checkbox', { name: text.group(text.account, text.website) })).not.toBeChecked()
    })

    test('give the setup reminder a Telegram column of its own, which the website’s box does not rule', async ({
      page
    }) => {
      await signedInAccount(page, language)
      await page.goto(`/${language}/app/settings/notifications`)
      // The website's box of the group is off, and the reminder, sent by Telegram alone, is still on there
      await page.getByRole('checkbox', { name: text.group(text.account, text.website) }).click()
      await expect(page.getByRole('checkbox', { name: text.group(text.account, text.website) })).not.toBeChecked()
      const group = page.getByRole('checkbox', { name: text.group(text.account, text.telegram) })
      await expect(group).toBeChecked()
      // Only the groups and the events that Telegram carries have a box in its column
      await expect(page.getByRole('checkbox', { name: text.group(text.keys, text.telegram) })).toHaveCount(0)
      // The group of the runs has one for the post that waits for review, on by default, beside the website's and the email's
      await page.getByRole('region', { name: text.runs }).locator('summary').click()
      await expect(page.getByRole('checkbox', { name: text.group(text.waits, text.telegram) })).toBeChecked()
      await expect(page.getByRole('checkbox', { name: text.group(text.failed, text.telegram) })).toHaveCount(0)

      await page.getByRole('region', { name: text.account }).locator('summary').click()
      const reminder = page.getByRole('checkbox', { name: text.group(text.reminder, text.telegram) })
      await expect(reminder).toBeChecked()
      await expect(page.getByRole('checkbox', { name: text.group(text.reminder, text.website) })).not.toBeChecked()
      await noOverflow(page)

      await reminder.click()
      await expect(reminder).not.toBeChecked()
      await expect(page.getByRole('checkbox', { name: text.group(text.reminder, text.website) })).not.toBeChecked()
      await page.reload()
      await page.getByRole('region', { name: text.account }).locator('summary').click()
      await expect(page.getByRole('checkbox', { name: text.group(text.reminder, text.telegram) })).not.toBeChecked()
      await noOverflow(page)
    })

    test('keep a switched-off group out of the list while the others come', async ({ page }) => {
      await signedInAccount(page, language)
      await page.goto(`/${language}/app/settings/notifications`)
      await page.getByRole('checkbox', { name: text.group(text.runs, text.website) }).click()
      await expect(page.getByRole('checkbox', { name: text.group(text.runs, text.website) })).not.toBeChecked()
      // The stub of the search refuses a query that names an outage: the run fails, and the key and its source are told of
      const { id } = await makePublishingBot(page, language, 'Energy outage')
      const live = page.waitForEvent('websocket', (socket) => socket.url().includes('/api/socket.io/'))
      await page.goto(`/${language}/app/bots/${id}`)
      await live

      await page.getByRole('button', { name: text.run }).click()

      await expect(page.getByRole('log').filter({ hasText: text.key })).toBeVisible({ timeout: 20_000 })
      await page.getByRole('button', { name: new RegExp(`^${text.bell}, `) }).click()
      const list = page.getByRole('dialog', { name: text.bell })
      await expect(list.getByRole('listitem').filter({ hasText: text.key })).toHaveCount(1)
      await expect(list.getByRole('listitem').filter({ hasText: text.failed })).toHaveCount(0)
      await expect(list.getByRole('link', { name: text.settingsLink })).toBeVisible()
    })

    test('show the admins their own group', async ({ page }) => {
      await adminOf(page, language, ['dashboard.view'])
      await page.goto(`/${language}/app/settings/notifications`)

      await expect(page.getByRole('heading', { level: 2, name: text.admin })).toBeVisible()
    })

    test('say that the emails are not sent yet, while the service has no sender', async ({ page }) => {
      await signedInAccount(page, language)
      await page.goto(`/${language}/app/settings/notifications`)

      await expect(page.getByRole('note')).toContainText(text.notSent)
      await noOverflow(page)
    })

    test('open the page of a link that stops a group, which refuses a token that is not the service’s', async ({
      page
    }) => {
      await page.goto(`/${language}/unsubscribe`)
      await expect(page.getByRole('alert').filter({ hasText: text.brokenLink })).toBeVisible()

      await page.goto(`/${language}/unsubscribe?token=nonsense`)
      await page.getByRole('button', { name: text.stop }).click()

      await expect(page.getByRole('alert').filter({ hasText: text.brokenLink })).toBeVisible()
      await noOverflow(page)
    })

    test('list the emails the service sent in the admin area, for an admin who may see them', async ({ page }) => {
      await adminOf(page, language, ['emails.view'])
      await page.goto(`/${language}/admin/emails`)

      await expect(page.getByRole('heading', { level: 1, name: text.emails })).toBeVisible()
      await expect(page.getByText(text.noEmails)).toBeVisible()
      await noOverflow(page)
    })
  })
}
