import { PERMISSION } from '@quaerentor/contracts'
import { expect, type Locator, type Page, test } from '@playwright/test'
import { type Language } from './support/account'
import { adminOf } from './support/admin'

// The groups of the admin menu that fold, and stay as the admin left them (I-186), on the desktop and on the phone
const TEXT = {
  uk: {
    menu: 'Меню',
    users: 'Користувачі та доступ',
    service: 'Сервіс',
    website: 'Вміст сайту',
    holds: 'Тут відкрита сторінка',
    pages: ['Тексти сайту', 'Юридичні сторінки']
  },
  en: {
    menu: 'Menu',
    users: 'Users and access',
    service: 'The service',
    website: 'Website content',
    holds: 'Holds the open page',
    pages: ['Website texts', 'Legal pages']
  }
} as const

/** The navigation of the admin area: the sidebar of a desktop, or the sheet that the menu button opens on a phone. */
async function navigation(page: Page, language: Language): Promise<Locator> {
  const open = page.getByRole('button', { name: TEXT[language].menu })
  if (await open.isVisible()) {
    await open.click()
    return page.getByRole('dialog').getByRole('navigation')
  }
  return page.locator('aside').getByRole('navigation')
}

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  test.describe(`the folding groups of the admin menu in ${language}`, () => {
    const text = TEXT[language]
    const permissions = [PERMISSION.UsersView, PERMISSION.AuditView, PERMISSION.ContentManage, PERMISSION.LegalManage]

    test('keeps a folded group over a reload, drawn folded by the server, with a cookie of the browser', async ({
      page
    }) => {
      await adminOf(page, language, permissions)
      await page.goto(`/${language}/admin`)
      const folding = (await navigation(page, language)).getByRole('button', { name: text.users })
      await expect(folding).toHaveAttribute('aria-expanded', 'true')

      await folding.click()

      await expect(folding).toHaveAttribute('aria-expanded', 'false')
      expect((await page.context().cookies()).find(({ name }) => name === 'admin_menu')?.value).toBe('users')

      // The server's own answer has the group folded: nothing changes between the first paint and the end of the load
      const first = await (await page.request.get(`/${language}/admin`)).text()
      expect(first).toMatch(new RegExp(`aria-expanded="false"[^>]*>(?:(?!</button>).)*${text.users}`, 's'))

      await page.reload()
      const after = await navigation(page, language)
      await expect(after.getByRole('button', { name: text.users })).toHaveAttribute('aria-expanded', 'false')
      await expect(after.getByRole('button', { name: text.service })).toHaveAttribute('aria-expanded', 'true')
    })

    test('shows the inner group of the website with its pages, which does not fold on its own', async ({ page }) => {
      await adminOf(page, language, permissions)
      await page.goto(`/${language}/admin`)
      const menu = await navigation(page, language)

      const inner = menu.getByRole('group', { name: text.website })
      for (const name of text.pages) await expect(inner.getByRole('link', { name })).toBeVisible()
      await expect(menu.getByRole('button', { name: text.website })).toHaveCount(0)
    })

    test('shows the inner group with the one page of it that an admin may open', async ({ page }) => {
      await adminOf(page, language, [PERMISSION.LegalManage])
      await page.goto(`/${language}/admin`)
      const inner = (await navigation(page, language)).getByRole('group', { name: text.website })

      await expect(inner.getByRole('link')).toHaveCount(1)
      await expect(inner.getByRole('link', { name: text.pages[1] })).toBeVisible()
    })

    test('says that a folded group holds the open page', async ({ page }) => {
      await adminOf(page, language, permissions)
      await page.goto(`/${language}/admin/audit`)
      const folding = (await navigation(page, language)).getByRole('button', { name: new RegExp(`^${text.service}`) })

      await folding.click()

      await expect(folding).toHaveAttribute('aria-expanded', 'false')
      await expect(folding).toContainText(text.holds)
    })
  })
}
