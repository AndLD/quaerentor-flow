import type { Locator, Page } from '@playwright/test'

/** What each language of the website calls itself, as the tabs of the admin area's editors say (task 26.5). */
export const LANGUAGE_TAB = {
  uk: 'Українська',
  en: 'English',
  ru: 'Русский',
  fr: 'Français',
  de: 'Deutsch',
  pl: 'Polski'
} as const

export type TabLanguage = keyof typeof LANGUAGE_TAB

/** Opens the tab of a language in an editor of the admin area, which shows one language at a time. */
export async function openLanguage(scope: Page | Locator, language: TabLanguage): Promise<void> {
  await scope.getByRole('tab', { name: new RegExp(`^${LANGUAGE_TAB[language]}`) }).click()
}
