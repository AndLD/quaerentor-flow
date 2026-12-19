import { expect, test } from '@playwright/test'
import { type Language } from './support/account'
import { adminOf } from './support/admin'
import { expectTable } from './support/table'

// The posts of the admin area (task 13.5): the page, its statistics and its search. The take-down of a post and the counts of real runs are
// checked by admin-bots.spec.ts, which makes a run that publishes.

const TEXT = {
  uk: {
    title: 'Дописи',
    statistics: 'За періоди',
    columns: ['Що', 'Сьогодні', '7 днів', '30 днів'],
    notFound: 'Сторінку не знайдено'
  },
  en: {
    title: 'Posts',
    statistics: 'By period',
    columns: ['What', 'Today', '7 days', '30 days'],
    notFound: 'Page not found'
  }
} as const satisfies Record<Language, object>

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the posts of the admin area in ${language}`, () => {
    test('shows the counts by period to an admin with posts.view', async ({ page }) => {
      await adminOf(page, language, ['posts.view'])

      await page.goto(`/${language}/admin/posts`)

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await expectTable(page, text.statistics, text.columns)
    })

    test('is not there for an admin without the permission', async ({ page }) => {
      await adminOf(page, language, ['users.view'])

      await page.goto(`/${language}/admin/posts`)

      await expect(page.getByRole('heading', { name: text.notFound })).toBeVisible()
    })
  })
}
