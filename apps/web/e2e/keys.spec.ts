import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'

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
    yes: 'Так, видалити',
    botTitle: 'API-ключі',
    botSave: 'Перевірити й зберегти ключ Tavily',
    ownKept: 'Власний ключ збережено, закінчується на …oooo',
    usesAccount: /Власного ключа немає: бот використовує ключ облікового запису/,
    ownedBy: 'Ці боти використовують власний ключ, а не цей:',
    removeOwn: 'Видалити власний ключ Tavily'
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
    yes: 'Yes, delete',
    botTitle: 'API keys',
    botSave: 'Check and save the Tavily key',
    ownKept: 'Own key set, ending …oooo',
    usesAccount: /No key of its own: this bot uses the account’s key/,
    ownedBy: 'These bots use a key of their own and not this one:',
    removeOwn: 'Delete the own Tavily key'
  }
} as const

/** A key of the stub of Tavily, which knows every key that does not start with `unknown`. */
const KEY = `tvly-${'z'.repeat(32)}`
/** A key for one bot alone, which the stub of Tavily knows too. */
const OWN_KEY = `tvly-${'q'.repeat(28)}oooo`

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

    test("a bot's own key sits beside the account's, is never shown again, and is deleted without touching it", async ({
      page
    }) => {
      const bot = await makeBot(page, language, 'Own keyed')
      await page.goto(`/${language}/app/keys`)
      await page.getByLabel(text.key, { exact: true }).fill(KEY)
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.getByText(text.kept)).toBeVisible()

      await page.goto(`/${language}/app/bots/${bot}/keys`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.botTitle)
      await expect(page.getByText(text.usesAccount)).toBeVisible()
      await page.getByLabel(text.key, { exact: true }).fill(OWN_KEY)
      await noOverflow(page)
      await page.getByRole('button', { name: text.botSave }).click()
      await expect(page.getByText(text.ownKept)).toBeVisible()
      await page.reload()
      await expect(page.getByText(text.ownKept)).toBeVisible()
      expect(await page.content()).not.toContain(OWN_KEY)
      expect(await (await page.request.get(`/api/bots/${bot}/keys`)).text()).not.toContain(OWN_KEY)

      await page.goto(`/${language}/app/keys`)
      await expect(page.getByText(text.ownedBy)).toBeVisible()
      await expect(page.getByRole('link', { name: 'Own keyed' })).toBeVisible()
      await expect(page.getByText(text.kept)).toBeVisible()

      await page.goto(`/${language}/app/bots/${bot}/keys`)
      await page.getByRole('button', { name: text.removeOwn }).click()
      await page.getByRole('button', { name: text.yes }).click()
      await expect(page.getByText(text.usesAccount)).toBeVisible()
      await page.goto(`/${language}/app/keys`)
      await expect(page.getByText(text.ownedBy)).toHaveCount(0)
      await expect(page.getByText(text.kept)).toBeVisible()
    })
  })
}
