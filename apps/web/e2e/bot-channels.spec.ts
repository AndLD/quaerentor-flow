import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'

const CHANNELS = {
  uk: {
    title: 'Канали публікації',
    card: 'Канали',
    channel: 'Адреса каналу',
    token: 'Токен бота',
    open: 'Додати канал',
    add: 'Перевірити й додати',
    leave: 'Відкинути те, що ви ввели?',
    discard: 'Відкинути',
    keep: 'Продовжити',
    cancel: 'Скасувати',
    added: '@energy_channel додано. Вигляд дописів змінюється в «Дизайн дописів».',
    cannotDelete: /не може видаляти повідомлення/,
    hasToken: 'Токен збережено, закінчується на …cccc',
    remove: 'Прибрати @energy_channel',
    yes: 'Так, прибрати',
    none: 'Каналів ще немає.'
  },
  en: {
    title: 'Publishing channels',
    card: 'Channels',
    channel: 'Channel address',
    token: 'Bot token',
    open: 'Add a channel',
    add: 'Check and add',
    leave: 'Throw away what you typed?',
    discard: 'Throw it away',
    keep: 'Keep editing',
    cancel: 'Cancel',
    added: '@energy_channel is added. Change its look in “Post design”.',
    cannotDelete: /may not delete messages/,
    hasToken: 'Token set, ending …cccc',
    remove: 'Remove @energy_channel',
    yes: 'Yes, remove',
    none: 'No channel yet.'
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

      // The button stands in the card of the channels, and opens the form in a window
      const card = page.getByRole('region', { name: text.card, exact: true })
      const opener = card.getByRole('button', { name: text.open })
      await opener.click()
      const window = page.getByRole('dialog', { name: text.open })
      await noOverflow(page)

      await window.getByLabel(text.channel).fill('@no_delete')
      await window.getByLabel(text.token).fill(TOKEN)
      await window.getByRole('button', { name: text.add }).click()
      // A refusal keeps the window open with what was typed
      await expect(window.getByRole('alert')).toHaveText(text.cannotDelete)
      await expect(window.getByLabel(text.channel)).toHaveValue('@no_delete')
      await expect(window.getByLabel(text.token)).toHaveValue(TOKEN)

      // Closing asks before it throws away what was typed
      await window.getByRole('button', { name: text.cancel }).click()
      await expect(window.getByText(text.leave)).toBeVisible()
      await window.getByRole('button', { name: text.keep }).click()
      await expect(window.getByLabel(text.channel)).toHaveValue('@no_delete')

      await window.getByLabel(text.channel).fill('@energy_channel')
      await noOverflow(page)
      await window.getByRole('button', { name: text.add }).click()

      await expect(window).toBeHidden()
      await expect(page.getByRole('status')).toHaveText(text.added)
      await expect(page.getByText(text.hasToken)).toBeVisible()
      await page.reload()
      await expect(page.getByText(text.hasToken)).toBeVisible()
      expect(await page.content()).not.toContain(TOKEN)
      expect(await (await page.request.get(`/api/bots/${id}`)).text()).not.toContain(TOKEN)

      await page.getByRole('button', { name: text.remove }).click()
      await page.getByRole('button', { name: text.yes }).click()
      // Where the list is empty, the button stands beside the word that it is
      await expect(card.getByText(text.none)).toBeVisible()
      await expect(opener).toBeVisible()

      // One topic of a forum group, written after a slash (I-100); the window is thrown away by a second press
      await opener.click()
      await window.getByLabel(text.channel).fill('-1001234567890/42')
      await window.getByRole('button', { name: text.cancel }).click()
      await window.getByRole('button', { name: text.discard }).click()
      await expect(window).toBeHidden()
      await expect(opener).toBeFocused()
      await opener.click()
      await expect(window.getByLabel(text.channel)).toHaveValue('')
      await window.getByLabel(text.channel).fill('-1001234567890/42')
      await window.getByLabel(text.token).fill(TOKEN)
      await window.getByRole('button', { name: text.add }).click()
      await expect(page.getByText(text.hasToken)).toBeVisible()
      await page.reload()
      await expect(page.getByText('-1001234567890/42').first()).toBeVisible()
    })
  })
}
