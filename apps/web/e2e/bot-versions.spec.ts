import type { BotConfiguration } from '@quaerentor/contracts'
import { expect, type Page, test } from '@playwright/test'
import { createAccount, signedInAccount, signInThroughApi } from './support/account'
import { adminOf } from './support/admin'
import { makeBot, noOverflow } from './support/bots'

// The history of a bot's versions is closed to users for now (I-222; it came with I-204): no link on the bot's page, the two pages and the user's routes answer as
// for what is not there, an admin reads the same history in the admin area, and the link to the runs is underlined at rest.

const TEXT = {
  uk: {
    runs: 'Запуски й дописи',
    versions: 'Версії налаштувань',
    notFound: 'Сторінку не знайдено',
    version: 'Версія 2'
  },
  en: {
    runs: 'Runs and posts',
    versions: 'Versions of the settings',
    notFound: 'Page not found',
    version: 'Version 2'
  },
  ru: { runs: 'Запуски и посты', versions: 'Версии настроек', notFound: 'Страница не найдена', version: 'Версия 2' }
} as const

interface SavedBot {
  readonly version: number
  readonly configuration: BotConfiguration
}

/** Saves the bot's settings with a change, as its user does; the next version is written whoever may read it. */
async function save(page: Page, id: string): Promise<void> {
  const { version, configuration } = (await (await page.request.get(`/api/bots/${id}`)).json()) as SavedBot
  const response = await page.request.put(`/api/bots/${id}`, {
    data: { version, configuration: { ...configuration, itemLimit: 12 } }
  })
  expect(response.ok()).toBe(true)
}

for (const language of ['uk', 'en', 'ru'] as const) {
  const text = TEXT[language]

  test.describe(`the versions of a bot in ${language}`, () => {
    let id: string

    test.beforeEach(async ({ page }) => {
      await signedInAccount(page, language)
      id = await makeBot(page, language)
      await save(page, id)
    })

    test('are not on the bot’s page, whose link to the runs is underlined at rest', async ({ page }) => {
      await page.goto(`/${language}/app/bots/${id}`)

      const runs = page.getByRole('link', { name: text.runs })
      await expect(runs).toBeVisible()
      await expect(page.getByRole('link', { name: text.versions })).toHaveCount(0)
      expect(await runs.evaluate((link) => getComputedStyle(link).textDecorationLine)).toContain('underline')
      await noOverflow(page)
    })

    test('are no page of the user’s, by an address that was saved, and no route of the API’s either', async ({
      page
    }) => {
      for (const path of [`/${language}/app/bots/${id}/versions`, `/${language}/app/bots/${id}/versions/2`]) {
        expect((await page.goto(path))?.status(), path).toBe(404)
        await expect(page.getByText(text.notFound).first()).toBeVisible()
      }
      expect((await page.request.post(`/api/bots/${id}/versions/search`, { data: {} })).status()).toBe(404)
      expect((await page.request.get(`/api/bots/${id}/versions/2`)).status()).toBe(404)
    })

    test('stay for an admin, who reads the history of the same bot in the admin area', async ({ browser }) => {
      const admin = await (await browser.newContext()).newPage()
      await adminOf(admin, language, ['bots.view'])

      await admin.goto(`/${language}/admin/bots/${id}/versions`)
      await expect(admin.getByTestId('version-list').getByRole('listitem')).toHaveCount(2)
      await admin.getByRole('link', { name: text.version }).click()
      await expect(admin.getByRole('heading', { level: 1, name: text.version })).toBeVisible()
      await admin.context().close()
    })

    test('are another user’s secret as before: they get nothing', async ({ browser, request }) => {
      const other = await browser.newContext()
      const there = await other.newPage()
      await signInThroughApi(there, await createAccount(request, language))
      expect((await there.request.get(`/api/bots/${id}/versions/2`)).status()).toBe(404)
      expect((await there.goto(`/${language}/app/bots/${id}/versions`))?.status()).toBe(404)
      await other.close()
    })
  })
}
