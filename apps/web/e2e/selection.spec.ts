import { expect, type Page, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { makePublishingBot } from './support/bots'

// What a press of the keys or a slip of the pointer selects (I-89): a user's data, errors and the preview of a post, and none of the words of
// the menus, buttons and headings. Selecting all is what a person does to copy a page, and it skips what cannot be selected.

const TEXT = {
  uk: { save: 'Зберегти', preview: 'Попередній перегляд', header: 'Заголовок', text: 'Текст', bots: 'Боти' },
  en: { save: 'Save', preview: 'Preview', header: 'Header', text: 'Text', bots: 'Bots' }
} as const satisfies Record<Language, object>

const selectedByAll = async (page: Page): Promise<string> => {
  await page.locator('main').click({ position: { x: 1, y: 1 } })
  await page.keyboard.press('ControlOrMeta+a')
  return page.evaluate(() => window.getSelection()?.toString() ?? '')
}

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`what can be selected, in ${language}`, () => {
    test('an email, not the menu and not a button', async ({ page }) => {
      const { email } = await signedInAccount(page, language)
      await page.goto(`/${language}/app/settings`)
      await expect(page.getByText(email).first()).toBeVisible()

      const selected = await selectedByAll(page)

      expect(selected).toContain(email)
      expect(selected).not.toContain(text.save)
      expect(selected).not.toContain(text.bots)
    })

    test('the preview of a post and the error of a field, not the buttons beside them', async ({ page }) => {
      await signedInAccount(page, language)
      const { id } = await makePublishingBot(page, language)
      await page.goto(`/${language}/app/bots/${id}/post`)
      const preview = page.getByRole('region', { name: text.preview })
      await expect(preview.locator('[data-selectable]')).not.toHaveCount(0)
      const shown = (await preview.locator('[data-selectable]').first().innerText()).split('\n')[0] ?? ''
      const header = page.getByRole('group', { name: text.header, exact: true }).getByLabel(text.text)
      await header.fill('{title} {date}')
      await page.getByRole('button', { name: text.save, exact: true }).click()
      await expect(header).toHaveAttribute('aria-invalid', 'true')
      const wrong = await page.locator('p[data-selectable].text-destructive').first().innerText()

      const selected = await selectedByAll(page)

      expect(selected).toContain(shown)
      expect(selected).toContain(wrong)
      expect(selected).not.toContain(text.save)
    })
  })
}
