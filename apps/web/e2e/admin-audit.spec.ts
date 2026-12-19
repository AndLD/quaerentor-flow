import { expect, type Locator, type Page, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { expectTable } from './support/table'

// The audit log of the admin area (task 13.8): the actions of an admin, and the filter of the page. The specs share one API, so a spec
// narrows the log to its own admin before it counts entries.

const TEXT = {
  uk: {
    table: 'Дії адміністраторів',
    columns: ['Коли (UTC)', 'Адмін', 'Дія', 'Об’єкт', 'Що змінено'],
    action: 'Дія',
    admin: 'Адмін: пошта або id',
    filter: 'Відфільтрувати',
    blocked: 'Користувача заблоковано',
    unblocked: 'Користувача розблоковано',
    none: 'За цим фільтром записів немає.',
    notFound: 'Сторінку не знайдено'
  },
  en: {
    table: 'The actions of the admins',
    columns: ['When (UTC)', 'Admin', 'Action', 'Object', 'What changed'],
    action: 'Action',
    admin: 'Admin: email or id',
    filter: 'Filter',
    blocked: 'User blocked',
    unblocked: 'User unblocked',
    none: 'No entry matches the filter.',
    notFound: 'Page not found'
  }
} as const satisfies Record<Language, object>

const rows = (page: Page, name: string): Locator => page.getByRole('table', { name }).locator('tbody tr')

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the audit log in ${language}`, () => {
    test('shows who did what, and narrows to an action and an admin', async ({ browser, page }) => {
      const admin = await adminOf(page, language, ['users.view', 'users.manage', 'audit.view'])
      const person = await (await browser.newContext()).newPage()
      const account = await signedInAccount(person, language)
      const found = await page.request.post('/api/admin/users/search', { data: { search: account.email } })
      const { users } = (await found.json()) as { users: { id: string }[] }
      const id = users[0]?.id ?? ''
      expect((await page.request.put(`/api/admin/users/${id}/block`)).ok()).toBe(true)
      expect((await page.request.delete(`/api/admin/users/${id}/block`)).ok()).toBe(true)

      await page.goto(`/${language}/admin/audit`)
      await page.getByLabel(text.admin).fill(admin.email)
      await page.getByRole('button', { name: text.filter }).click()
      await expect(rows(page, text.table)).toHaveCount(2)
      await expectTable(page, text.table, text.columns)

      await page.getByLabel(text.action, { exact: true }).selectOption('user.block')
      await page.getByRole('button', { name: text.filter }).click()
      await expect(rows(page, text.table)).toHaveCount(1)
      await expect(rows(page, text.table).first()).toContainText(text.blocked)
      await expect(rows(page, text.table).first()).toContainText(account.email)

      await page.getByLabel(text.action, { exact: true }).selectOption('role.delete')
      await page.getByRole('button', { name: text.filter }).click()
      await expect(page.getByText(text.none)).toBeVisible()
    })

    test('is not there for an admin without the permission', async ({ page }) => {
      await adminOf(page, language, ['users.view'])

      await page.goto(`/${language}/admin/audit`)

      await expect(page.getByRole('heading', { name: text.notFound })).toBeVisible()
    })
  })
}
