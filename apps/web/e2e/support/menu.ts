import type { Page } from '@playwright/test'
import type { AccountLanguage } from './account'
import { wordsOf } from './words'

/** Opens the person's menu under the avatar in the header. */
export async function openUserMenu(page: Page, language: AccountLanguage): Promise<void> {
  await page.getByRole('button', { name: wordsOf(language).account, exact: true }).click()
}

export async function signOutByMenu(page: Page, language: AccountLanguage): Promise<void> {
  await openUserMenu(page, language)
  await page.getByRole('menuitem', { name: wordsOf(language).signOut }).click()
}
