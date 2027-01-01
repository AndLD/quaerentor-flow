import AxeBuilder from '@axe-core/playwright'
import { PERMISSION } from '@quaerentor/contracts'
import { expect, test } from '@playwright/test'
import type { Language } from './support/account'
import { adminOf } from './support/admin'
import { finderField, finderOptions, finderTexts } from './support/finder'
import { noOverflow } from './support/bots'
import { messages } from '../src/i18n/messages'

// I-246: the admin area's search in its header: the suggestions of an admin are those of their permissions, and each leads to its page and its anchor.

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const texts = finderTexts(language)
  const admin = messages[language].Admin

  test.describe(`the admin area's search in ${language}`, () => {
    test('suggests the pages of the admin’s one permission by keyboard, and nothing of the others, in the list or in what the server sent', async ({
      page
    }) => {
      await adminOf(page, language, [PERMISSION.AuditView])
      await page.goto(`/${language}/admin`)
      const field = await finderField(page, language)
      await field.click()
      await field.fill(admin.audit.slice(0, 4))

      const options = finderOptions(page)
      await expect(options).toHaveCount(1)
      await expect(options.first()).toContainText(admin.audit)
      await field.press('ArrowDown')
      await field.press('Enter')
      await expect(page).toHaveURL(new RegExp(`/${language}/admin/audit$`))

      // A page that the admin has no permission for is not found, by name or by what is said of it
      const again = await finderField(page, language)
      await again.click()
      await again.fill(admin.roles)
      await expect(finderOptions(page)).toHaveCount(0)
      await expect(page.getByTestId('finder-status').filter({ hasText: texts.none })).toHaveCount(1)
      await noOverflow(page)

      const sent = await page.request.get(`/${language}/admin/finder`)
      const answer = (await sent.json()) as { items: { href: string }[]; bots: unknown[] }
      expect(answer.items.map(({ href }) => href)).toEqual(['/admin', '/admin/audit'])
      expect(answer.bots).toEqual([])
      expect(JSON.stringify(answer)).not.toContain(admin.roles)
    })

    test('leads to a card, scrolls to it, marks it, and opens the fold that holds it', async ({ page }) => {
      await adminOf(page, language, [PERMISSION.DashboardView, PERMISSION.DefaultsManage, PERMISSION.UsersLimits])
      await page.goto(`/${language}/admin`)
      let field = await finderField(page, language)
      await field.click()
      await field.fill(messages[language].Finder.entries['admin-defaults-presets'].name)
      await finderOptions(page).first().click()
      await expect(page).toHaveURL(new RegExp(`/${language}/admin/defaults#presets$`))
      await expect(page.locator('#presets')).toBeInViewport()
      await expect(page.locator('#presets')).toHaveAttribute('data-landed', '')

      field = await finderField(page, language)
      await field.click()
      await field.fill(messages[language].Finder.entries['admin-dashboard-queues'].name)
      await finderOptions(page).first().click()
      await expect(page).toHaveURL(new RegExp(`/${language}/admin/dashboard#queues$`))
      await expect(page.locator('#queues')).toBeInViewport()
      await expect(page.locator('#queues').getByRole('button', { expanded: true })).toHaveCount(1)
    })

    test('has an open list that axe finds nothing wrong with, and does not widen the page', async ({ page }) => {
      await adminOf(page, language, [PERMISSION.AuditView, PERMISSION.UsersView])
      await page.goto(`/${language}/admin`)
      // A toast of another spec's account may take the focus off the field, which closes the list: the field is opened again
      await expect(async () => {
        const field = await finderField(page, language)
        await field.click()
        await field.fill(admin.users.slice(0, 3))
        await expect(finderOptions(page).first()).toBeVisible({ timeout: 2000 })
      }).toPass()
      const results = await new AxeBuilder({ page }).include('header').analyze()
      expect(results.violations).toEqual([])
      await noOverflow(page)
      await page.keyboard.press('Escape')
      await expect(finderOptions(page)).toHaveCount(0)
    })
  })
}
