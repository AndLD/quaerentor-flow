import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'

const CHANNELS = {
  uk: {
    title: 'Його канали',
    channel: 'Адреса каналу',
    token: 'Токен бота',
    add: 'Перевірити й додати',
    added: '@energy_channel додано. Вигляд дописів змінюється в «Який вигляд мають дописи».',
    cannotDelete: /не може видаляти повідомлення/,
    hasToken: 'Токен збережено, закінчується на …cccc',
    remove: 'Прибрати @energy_channel',
    yes: 'Так, прибрати',
    none: 'Каналів ще немає. Додайте канал нижче.'
  },
  en: {
    title: 'Its channels',
    channel: 'Channel address',
    token: 'Bot token',
    add: 'Check and add',
    added: '@energy_channel is added. Change its look in “How its posts look”.',
    cannotDelete: /may not delete messages/,
    hasToken: 'Token set, ending …cccc',
    remove: 'Remove @energy_channel',
    yes: 'Yes, remove',
    none: 'No channel yet. Add one below.'
  }
} as const

/** A token of the stub of Telegram, which takes any. */
const TOKEN = `77700011:${'c'.repeat(35)}`

for (const language of ['uk', 'en'] as const) {
  const text = CHANNELS[language]

  test.describe(`the channels of a bot in ${language}`, () => {
    let id: string

    test.beforeEach(async ({ page }) => {
      await signedInAccount(page, language)
      id = await makeBot(page, language)
    })

    test('refuse a channel where the bot may not delete, then add one, keep its token hidden, and remove it', async ({
      page
    }) => {
      await page.goto(`/${language}/app/bots/${id}`)
      await page.getByRole('link', { name: text.title }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)

      await page.getByLabel(text.channel).fill('@no_delete')
      await page.getByLabel(text.token).fill(TOKEN)
      await page.getByRole('button', { name: text.add }).click()
      await expect(page.getByRole('main').getByRole('alert')).toHaveText(text.cannotDelete)

      await page.getByLabel(text.channel).fill('@energy_channel')
      await noOverflow(page)
      await page.getByRole('button', { name: text.add }).click()

      await expect(page.getByRole('status')).toHaveText(text.added)
      await expect(page.getByText(text.hasToken)).toBeVisible()
      await page.reload()
      await expect(page.getByText(text.hasToken)).toBeVisible()
      expect(await page.content()).not.toContain(TOKEN)
      expect(await (await page.request.get(`/api/bots/${id}`)).text()).not.toContain(TOKEN)

      await page.getByRole('button', { name: text.remove }).click()
      await page.getByRole('button', { name: text.yes }).click()
      await expect(page.getByText(text.none)).toBeVisible()

      // One topic of a forum group, written after a slash (I-100)
      await page.getByLabel(text.channel).fill('-1001234567890/42')
      await page.getByLabel(text.token).fill(TOKEN)
      await page.getByRole('button', { name: text.add }).click()
      await expect(page.getByText(text.hasToken)).toBeVisible()
      await page.reload()
      await expect(page.getByText('-1001234567890/42').first()).toBeVisible()
    })
  })
}
