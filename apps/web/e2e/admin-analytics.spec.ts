import { expect, test } from '@playwright/test'
import type { Language } from './support/account'
import { adminOf } from './support/admin'

// The analytics page of the admin area (task 14.12, `analytics.view`): the main web server has no Umami set, so the page says so; the link to
// the statistics is held by the unit tests, with the address of Umami at hand.

const TEXT = {
  uk: { link: 'Аналітика', title: 'Аналітика', notSet: 'Umami не налаштовано', event: 'sign-up-submitted' },
  en: { link: 'Analytics', title: 'Analytics', notSet: 'Umami is not set up', event: 'sign-up-submitted' }
} as const satisfies Record<Language, object>

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the analytics page in ${language}`, () => {
    test('is open to an admin with analytics.view, who is told that Umami is not set up', async ({ page }) => {
      await adminOf(page, language, ['analytics.view'])
      await page.goto(`/${language}/admin/analytics`)

      await expect(page.getByRole('heading', { level: 1, name: text.title })).toBeVisible()
      await expect(page.getByRole('status')).toContainText(text.notSet)
      await expect(page.getByText(text.event)).toBeVisible()
      await expect(page.getByRole('link', { name: /Umami/ })).toHaveCount(0)
      const width = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0)
    })

    test('is not found by an admin without it', async ({ page }) => {
      await adminOf(page, language, ['audit.view'])
      const answer = await page.goto(`/${language}/admin/analytics`)

      expect(answer?.status()).toBe(404)
    })
  })
}
