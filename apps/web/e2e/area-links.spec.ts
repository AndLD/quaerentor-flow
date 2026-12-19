import { PERMISSION } from '@quaerentor/contracts'
import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { openUserMenu } from './support/menu'

// The links between the cabinet and the admin area in the person's menu (I-97)
const TEXT = {
  uk: { admin: 'Адмін-панель', cabinet: 'Кабінет', settings: 'Налаштування' },
  en: { admin: 'Admin area', cabinet: 'Cabinet', settings: 'Settings' }
} as const

for (const locale of ['uk', 'en'] as const satisfies readonly Language[]) {
  test.describe(`the menu's way between the areas in ${locale}`, () => {
    const text = TEXT[locale]

    test('takes an admin to the admin area and back', async ({ page }) => {
      await adminOf(page, locale, [PERMISSION.UsersView])
      await page.goto(`/${locale}/app`)

      await openUserMenu(page, locale)
      await page.getByRole('menuitem', { name: text.admin }).click()

      await expect(page).toHaveURL(`/${locale}/admin`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.admin)

      await openUserMenu(page, locale)
      await expect(page.getByRole('menuitem', { name: text.admin })).toHaveCount(0)
      await page.getByRole('menuitem', { name: text.cabinet }).click()

      await expect(page).toHaveURL(`/${locale}/app`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.cabinet)
    })

    test('gives a person with no role no way to the admin area', async ({ page }) => {
      await signedInAccount(page, locale)
      await page.goto(`/${locale}/app`)

      await openUserMenu(page, locale)

      await expect(page.getByRole('menuitem', { name: text.settings })).toBeVisible()
      await expect(page.getByRole('menuitem', { name: text.admin })).toHaveCount(0)
    })
  })
}
