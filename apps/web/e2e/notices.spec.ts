import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { noOverflow } from './support/bots'
import { openLanguage } from './support/language-tabs'

// The notice of an admin to every user (task 15.6). A notice reaches every account of the one service the specs share, and the other specs
// count the notifications of their own users, so this spec runs by itself, after them (the projects `notices-*` of the Playwright config).
// For the same reason its own tests run one at a time: a notice sent in one language would reach the user of the other's test.
test.describe.configure({ mode: 'default' })

const TEXT = {
  uk: {
    bell: 'Сповіщення',
    title: 'Повідомлення від сервісу',
    inUk: 'Текст, Українська',
    inEn: 'Текст, English',
    preview: 'Переглянути',
    check: 'Перевірте повідомлення',
    edit: 'Змінити',
    sent: 'Повідомлення передано',
    notFound: 'Сторінку не знайдено',
    error: 'Напишіть текст, до 500 символів.'
  },
  en: {
    bell: 'Notifications',
    title: 'A notice from the service',
    inUk: 'Text, Українська',
    inEn: 'Text, English',
    preview: 'Preview',
    check: 'Check the notice',
    edit: 'Edit',
    sent: 'The notice was handed to',
    notFound: 'Page not found',
    error: 'Write the text, up to 500 characters.'
  }
} as const satisfies Record<Language, object>

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]
  const uk = `Завтра о 10:00 технічні роботи (${language})`
  const en = `Maintenance tomorrow at 10:00 (${language})`

  test.describe(`the notice to every user in ${language}`, () => {
    test('is written in both languages, previewed, sent, and read in the bell of a user in their language', async ({
      browser,
      page
    }) => {
      const person = await (await browser.newContext()).newPage()
      await signedInAccount(person, language)
      await person.goto(`/${language}/app`)
      await adminOf(page, language, ['notices.send'])

      await page.goto(`/${language}/admin/notices`)
      await openLanguage(page, 'uk')
      await page.getByLabel(text.inUk, { exact: true }).fill(uk)
      await page.getByRole('button', { name: text.preview }).click()
      // Both texts are needed
      await expect(page.getByText(text.error).first()).toBeVisible()
      await openLanguage(page, 'en')
      await page.getByLabel(text.inEn, { exact: true }).fill(en)
      await page.getByRole('button', { name: text.preview }).click()

      await expect(page.getByRole('heading', { name: text.check })).toBeVisible()
      await expect(page.getByText(uk)).toBeVisible()
      await expect(page.getByText(en)).toBeVisible()
      await noOverflow(page)
      // The box "Also by email" is filled in from the switch of the emails to every user, which is off at first (I-253)
      await expect(page.getByTestId('email-also-box')).toBeVisible()
      await expect(page.getByTestId('email-also-box').getByRole('checkbox')).not.toBeChecked()
      await page.getByRole('button', { name: /^(Надіслати|Send to)/ }).click()

      await expect(page.getByRole('status')).toContainText(text.sent)
      await person.reload()
      await person.getByRole('button', { name: new RegExp(`^${text.bell}`) }).click()
      const item = person.getByRole('dialog', { name: text.bell }).getByRole('listitem')
      await expect(item).toHaveCount(1)
      await expect(item).toContainText(text.title)
      await expect(item).toContainText(language === 'uk' ? uk : en)
      await expect(item).not.toContainText(language === 'uk' ? en : uk)
      await noOverflow(person)
    })

    test('switches the emails to every user on and off again on the page Emails, which the API holds and the audit log records (I-253)', async ({
      page
    }) => {
      await adminOf(page, language, ['emails.view', 'emails.manage', 'audit.view'])
      await page.goto(`/${language}/admin/emails`)
      const box = page.getByTestId('email-group-everyone').getByRole('switch')
      const enabledOf = async (): Promise<boolean | null | undefined> =>
        (
          (await (await page.request.get('/api/admin/emails/kinds')).json()) as {
            groups: { group: string; enabled: boolean | null }[]
          }
        ).groups.find(({ group }) => group === 'everyone')?.enabled

      await box.click()
      await expect(box).toBeChecked()
      expect(await enabledOf()).toBe(true)

      await box.click()
      await expect(box).not.toBeChecked()
      expect(await enabledOf()).toBe(false)
      const audit = await page.request.post('/api/admin/audit/search', {
        data: { action: 'email_switch.set', target: 'everyone' }
      })
      expect(((await audit.json()) as { entries: unknown[] }).entries.length).toBeGreaterThanOrEqual(2)
    })

    test('is closed to an admin without notices.send', async ({ page }) => {
      await adminOf(page, language, ['emails.view'])

      await page.goto(`/${language}/admin/notices`)

      await expect(page.getByText(text.notFound)).toBeVisible()
    })
  })
}
