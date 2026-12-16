import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { noOverflow } from './support/bots'

const KEYS = {
  uk: {
    open: 'Керувати ключами',
    title: 'API-ключі',
    key: 'Ключ Tavily',
    newKey: 'Новий ключ Tavily',
    save: 'Перевірити й зберегти ключ Tavily',
    refused: /ключ не прийнято/,
    kept: 'Ключ збережено, закінчується на …zzzz',
    works: 'Працював, коли його востаннє використовували.',
    remove: 'Видалити ключ Tavily',
    yes: 'Так, видалити'
  },
  en: {
    open: 'Manage your keys',
    title: 'API keys',
    key: 'Tavily key',
    newKey: 'New Tavily key',
    save: 'Check and save the Tavily key',
    refused: /key was refused/,
    kept: 'Key set, ending …zzzz',
    works: 'It worked the last time it was used.',
    remove: 'Delete the Tavily key',
    yes: 'Yes, delete'
  }
} as const

/** A key of the stub of Tavily, which knows every key that does not start with `unknown`. */
const KEY = `tvly-${'z'.repeat(32)}`

for (const language of ['uk', 'en'] as const) {
  const text = KEYS[language]

  test.describe(`the user's keys in ${language}`, () => {
    test.beforeEach(async ({ page }) => {
      await signedInAccount(page, language)
    })

    test('are checked and added, never shown again, and deleted', async ({ page }) => {
      await page.goto(`/${language}/app`)
      await page.getByRole('link', { name: text.open }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)

      await page.getByLabel(text.key, { exact: true }).fill(`unknown-${'u'.repeat(20)}`)
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.getByRole('main').getByRole('alert')).toHaveText(text.refused)

      await page.getByLabel(text.key, { exact: true }).fill(KEY)
      await noOverflow(page)
      await page.getByRole('button', { name: text.save }).click()

      await expect(page.getByText(text.kept)).toBeVisible()
      await expect(page.getByText(text.works)).toBeVisible()
      await page.reload()
      await expect(page.getByText(text.kept)).toBeVisible()
      expect(await page.content()).not.toContain(KEY)
      expect(await (await page.request.get('/api/account/keys')).text()).not.toContain(KEY)

      await page.getByRole('button', { name: text.remove }).click()
      await page.getByRole('button', { name: text.yes }).click()
      await expect(page.getByLabel(text.key, { exact: true })).toBeVisible()
      await expect(page.getByText(text.kept)).toHaveCount(0)
    })
  })
}
