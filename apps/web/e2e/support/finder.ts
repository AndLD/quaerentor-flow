import type { Locator, Page } from '@playwright/test'
import { messages } from '../../src/i18n/messages'
import type { Language } from './account'

/** The texts of the header's search in a language. */
export const finderTexts = (language: Language): (typeof messages)['en']['FinderUi'] => messages[language].FinderUi

/** The field of the header's search: on a phone the icon opens it over the whole width first. */
export async function finderField(page: Page, language: Language): Promise<Locator> {
  const texts = finderTexts(language)
  const field = page.getByRole('combobox', { name: texts.label })
  if (!(await field.isVisible())) await page.getByRole('button', { name: texts.open }).click()
  return field
}
