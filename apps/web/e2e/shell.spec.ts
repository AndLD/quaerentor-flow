import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'

const LANGUAGES = [
  {
    locale: 'uk',
    landing: 'Те, за чим ви стежите, знайде вас',
    cabinet: 'Кабінет',
    notFound: 'Сторінку не знайдено'
  },
  {
    locale: 'en',
    landing: 'What you follow finds you',
    cabinet: 'Cabinet',
    notFound: 'Page not found'
  }
] as const

for (const { locale, landing, cabinet, notFound } of LANGUAGES) {
  test.describe(`the shell in ${locale}`, () => {
    test('shows the public site, and the cabinet and the admin area to a signed-in person', async ({ page }) => {
      await signedInAccount(page, locale)
      await page.goto(`/${locale}`)
      await expect(page.locator('html')).toHaveAttribute('lang', locale)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(landing)

      await page.getByRole('link', { name: cabinet }).click()
      await expect(page).toHaveURL(`/${locale}/app`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(cabinet)

      // The admin area is there for who holds a role only (13.2): a person with none does not find it
      const admin = await page.goto(`/${locale}/admin`)
      expect(admin?.status()).toBe(404)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(notFound)
    })

    test('closes the cabinet and the admin area to a visitor who is not signed in', async ({ page }) => {
      for (const area of ['app', 'admin']) {
        await page.goto(`/${locale}/${area}`)

        await expect(page).toHaveURL(`/${locale}/sign-in?next=%2F${area}`)
      }
    })

    test('answers not found in its language', async ({ page }) => {
      const response = await page.goto(`/${locale}/nothing`)

      expect(response?.status()).toBe(404)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(notFound)
    })

    test('fits the screen, with the sidebar as a menu below 1024 pixels', async ({ page, viewport }) => {
      await signedInAccount(page, locale)
      await page.goto(`/${locale}/app`)
      const menu = page.getByRole('button', { name: locale === 'uk' ? 'Меню' : 'Menu' })
      const wide = (viewport?.width ?? 0) >= 1024

      await expect(menu).toBeVisible({ visible: !wide })
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
    })
  })
}

test('the language follows the browser and then the choice', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-US' })
  const page = await context.newPage()

  await page.goto('/')
  await expect(page).toHaveURL('/en')
  await page.getByRole('combobox', { name: 'Language' }).selectOption('uk')
  await expect(page).toHaveURL('/uk')
  await page.goto('/')
  await expect(page).toHaveURL('/uk')

  await context.close()
})
