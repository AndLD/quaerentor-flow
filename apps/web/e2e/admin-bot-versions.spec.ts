import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { makeBot, noOverflow } from './support/bots'

// The history of a bot's versions in the admin area (I-205): the table of the user's page with the admin named, one version opened, a private source without
// its address, and the page closed to an admin who may not see bots.

const TEXT = {
  uk: {
    link: 'Версії налаштувань',
    named: 'Зробив адміністратор:',
    userSees: 'Зробив адміністратор',
    version: (number: number): string => `Версія ${String(number)}`,
    all: 'Усі версії',
    private: 'Джерело, яке користувач тримає приватним: його адресу не показано',
    notFound: 'Сторінку не знайдено'
  },
  en: {
    link: 'Versions of the settings',
    named: 'Made by an admin:',
    userSees: 'Made by an admin',
    version: (number: number): string => `Version ${String(number)}`,
    all: 'All the versions',
    private: 'A source that its user keeps private: its address is not shown',
    notFound: 'Page not found'
  }
} as const satisfies Record<Language, object>

const PRIVATE_FEED = 'https://private-feed.example/secret-section/rss.xml'

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the versions of a bot in the admin area, in ${language}`, () => {
    test('names the admin who made a version, opens it, and tells the user only "an admin"', async ({
      browser,
      page
    }) => {
      const { email } = await adminOf(page, language, ['bots.view', 'library.manage'])
      const user = await (await browser.newContext()).newPage()
      await signedInAccount(user, language)
      const botId = await makeBot(user, language)
      expect(
        (await page.request.put(`/api/admin/bots/${botId}/sources/google-news`, { data: { enabled: false } })).ok()
      ).toBe(true)

      await page.goto(`/${language}/admin/bots/${botId}`)
      await page.getByTestId('bot-versions-link').click()

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.link)
      const rows = page.getByTestId('version-list').getByRole('listitem')
      await expect(rows).toHaveCount(2)
      await expect(rows.nth(0)).toContainText(text.version(2))
      await expect(rows.nth(0)).toContainText(text.named)
      await expect(rows.nth(0).getByRole('link', { name: email })).toBeVisible()
      await noOverflow(page)

      await page.getByRole('link', { name: text.version(2) }).click()
      await expect(page.getByTestId('version-change-sources')).toBeVisible()
      await expect(page.getByRole('link', { name: email })).toBeVisible()
      await noOverflow(page)
      await page.getByRole('link', { name: text.all }).click()
      await expect(page).toHaveURL(`/${language}/admin/bots/${botId}/versions`)

      await user.goto(`/${language}/app/bots/${botId}/versions`)
      const own = user.getByTestId('version-list').getByRole('listitem').nth(0)
      await expect(own).toContainText(text.userSees)
      await expect(own).not.toContainText(email)
      await user.context().close()
    })

    test('does not show the address of a private source, at the width of a phone and on the desktop', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['bots.view'])
      const user = await (await browser.newContext()).newPage()
      await signedInAccount(user, language)
      const botId = await makeBot(user, language)
      const added = await user.request.post(`/api/bots/${botId}/sources`, {
        data: { kind: 'feed', address: PRIVATE_FEED, name: 'A private feed', private: true }
      })
      expect(added.ok()).toBe(true)

      for (const size of [
        { width: 360, height: 800 },
        { width: 1280, height: 800 }
      ]) {
        await page.setViewportSize(size)
        await page.goto(`/${language}/admin/bots/${botId}/versions/2`)
        await expect(page.getByTestId('version-changes')).toContainText(text.private)
        await expect(page.locator('body')).not.toContainText('private-feed.example')
        await noOverflow(page)
      }
      await user.goto(`/${language}/app/bots/${botId}/versions/2`)
      await expect(user.locator('body')).toContainText('private-feed.example')
      await user.context().close()
    })

    test('is closed to an admin who may not see bots', async ({ browser, page }) => {
      await adminOf(page, language, ['users.view'])
      const user = await (await browser.newContext()).newPage()
      await signedInAccount(user, language)
      const botId = await makeBot(user, language)

      expect((await page.goto(`/${language}/admin/bots/${botId}/versions`))?.status()).toBe(404)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.notFound)
      expect((await page.request.post(`/api/admin/bots/${botId}/versions/search`, { data: {} })).status()).toBe(403)
      expect((await page.request.get(`/api/admin/bots/${botId}/versions/1`)).status()).toBe(403)
      await user.context().close()
    })
  })
}
