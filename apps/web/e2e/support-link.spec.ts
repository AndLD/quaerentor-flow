import { expect, test } from '@playwright/test'
import type { Language } from './support/account'
import { noOverflow } from './support/bots'
import { SUPPORT_SITE_URL, SUPPORT_URL } from './support/ports'

// The "Support us" link (task 14.8, Q23): in the header, the footer and the landing page while the address is set, and nowhere while it is
// not. The site of the other specs has no address; a second web server of the same build has it (playwright.config.ts).
const TEXT = {
  uk: { link: 'Підтримати нас', title: 'Підтримайте проєкт' },
  en: { link: 'Support us', title: 'Support the project' }
} as const satisfies Record<Language, object>

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the "Support us" link in ${language}`, () => {
    test('is in the header, the landing page and the footer with the address, each opening it in a new tab', async ({
      page
    }) => {
      await page.goto(`${SUPPORT_SITE_URL}/${language}`)

      const links = page.getByRole('link', { name: text.link })
      await expect(links).toHaveCount(3)
      const header = page.getByRole('banner').getByRole('link', { name: text.link })
      const section = page.getByRole('region', { name: text.title }).getByRole('link', { name: text.link })
      const footer = page.getByRole('contentinfo').getByRole('link', { name: text.link })
      for (const link of [header, section, footer]) {
        await expect(link).toBeVisible()
        await expect(link).toHaveAttribute('href', SUPPORT_URL)
        await expect(link).toHaveAttribute('target', '_blank')
        await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      }
      await noOverflow(page)
    })

    test('is in the header and the footer of the other pages of the site with the address', async ({ page }) => {
      await page.goto(`${SUPPORT_SITE_URL}/${language}/terms`)

      await expect(page.getByRole('banner').getByRole('link', { name: text.link })).toHaveAttribute('href', SUPPORT_URL)
      await expect(page.getByRole('contentinfo').getByRole('link', { name: text.link })).toHaveAttribute(
        'href',
        SUPPORT_URL
      )
      await noOverflow(page)
    })

    test('is nowhere on the site while the address is not set', async ({ page }) => {
      for (const path of ['', '/terms', '/privacy', '/sign-in']) {
        await page.goto(`/${language}${path}`)

        await expect(page.getByRole('contentinfo')).toBeVisible()
        await expect(page.getByRole('link', { name: text.link })).toHaveCount(0)
        await expect(page.getByRole('region', { name: text.title })).toHaveCount(0)
        await noOverflow(page)
      }
    })
  })
}
