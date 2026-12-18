import type { Page } from '@playwright/test'
import type { Language } from './account'
import { TEXTS } from './texts'

/** Opens the person's menu under the avatar in the header. */
export async function openUserMenu(page: Page, language: Language): Promise<void> {
  await page.getByRole('button', { name: TEXTS[language].account, exact: true }).click()
}

export async function signOutByMenu(page: Page, language: Language): Promise<void> {
  await openUserMenu(page, language)
  await page.getByRole('menuitem', { name: TEXTS[language].signOut }).click()
}
