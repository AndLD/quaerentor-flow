import type { Locator, Page } from '@playwright/test'
import { messages } from '../../src/i18n/messages'
import type { Language } from './account'

/** The texts of the header's search in a language. */
export const finderTexts = (language: Language): (typeof messages)['en']['FinderUi'] => messages[language].FinderUi

/** The field of the header's search: on a phone the icon opens it over the whole width first. */
export async function finderField(page: Page, language: Language): Promise<Locator> {
  const texts = finderTexts(language)
  const field = page.getByRole('combobox', { name: texts.label })
  if (!(await field.isVisible()))
    await page.locator('header').getByRole('button', { name: texts.open, exact: true }).click()
  return field
}

/** The suggestions of the header's search: the language's own select has options too, so they are asked of the list that the field controls. */
export const finderOptions = (page: Page): Locator => page.locator('[role="listbox"]').getByRole('option')
