import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'
import { ADMIN_URL } from './support/ports'
import { messages } from '../src/i18n/messages'

// Task I-233: a guest of a bot who is its manager does all that its owner does but share it, hand it over and delete it. The owner reads what a manager may do
// in the sharing window before they make anyone one; the manager connects a channel with a token, gives a key of the bot's own, publishes the bot under the
// owner's name and takes it out; the owner is told of each at once and sees who gave what, and then ends the access, which holds at the manager's next request.
// At the desktop's width and at the phone's, in two languages.

/** A token of the stub of Telegram, which takes any. */
const TOKEN = `77700011:${'c'.repeat(35)}`
/** A key of the stub of Tavily, which knows every key that does not start with `unknown`. */
const KEY = `tvly-${'q'.repeat(28)}oooo`

const KEYS = {
  uk: {
    key: 'Ключ Tavily',
    save: 'Перевірити й зберегти ключ Tavily',
    kept: 'Власний ключ збережено, закінчується на …oooo'
  },
  en: { key: 'Tavily key', save: 'Check and save the Tavily key', kept: 'Own key set, ending …oooo' }
} as const

const masked = (email: string): string => `${email.slice(0, 1)}***@e***.com`

for (const language of ['uk', 'en'] as const) {
  const sharing = messages[language].Sharing
  const channels = messages[language].Bots.channels
  const library = messages[language].Bots.library
  const text = KEYS[language]

  test.describe(`the manager of a bot in ${language}`, () => {
    test('is made in the window that says what they may do, connects a channel, gives a key, publishes and takes the bot out, and loses the access when the owner ends it', async ({
      browser,
      page
    }) => {
      await signedInAccount(page, language)
      expect((await page.request.patch('/api/account', { data: { name: 'Ada Lovelace' } })).ok()).toBe(true)
      const botId = await makeBot(page, language, 'Managed news')
      const manager = await (await browser.newContext()).newPage()
      const managerAccount = await signedInAccount(manager, language)

      // The window says, before the owner makes anyone a manager, that they publish under the owner's name and that what they give stays
      await page.goto(`/${language}/app/bots/${botId}`)
      await page.getByTestId('share-open').click()
      const window = page.getByRole('dialog')
      await expect(window.getByTestId('access-explained')).toContainText(sharing.window.access.managerWhat.slice(0, 24))
      await expect(window.getByTestId('manager-publishes')).toContainText(
        sharing.window.access.managerPublishes.slice(0, 24)
      )
      await window.locator('input[name="email"]').first().fill(managerAccount.email)
      await window.locator('select[name="access"]').first().selectOption('manager')
      await window.getByRole('button', { name: sharing.window.invite.send, exact: true }).click()
      const made = window.getByTestId('invited')
      const link = (await made.getByTestId('invitation-link').inputValue()).replace(/^https?:\/\/[^/]+/u, '')
      await noOverflow(page)
      await window.getByRole('button', { name: sharing.window.close, exact: true }).last().click()

      await manager.goto(link)
      await expect(manager.getByText(messages[language].Invitations.managerLead)).toBeVisible()
      await manager.getByRole('button', { name: messages[language].Invitations.accept, exact: true }).click()
      await expect(manager).toHaveURL(new RegExp(`/${language}/app/bots/${botId}$`))

      // The manager's page is the owner's but for sharing and deleting: the bot may be left, the keys are among the places to set up
      await expect(manager.getByTestId('standing-note')).toBeVisible()
      await expect(manager.getByTestId('share-open')).toHaveCount(0)
      await expect(manager.getByRole('button', { name: messages[language].Bots.delete.button })).toHaveCount(0)
      await expect(manager.getByRole('button', { name: sharing.leave.button })).toBeVisible()
      await noOverflow(manager)

      // A channel with its token: they are told first that what they give stays with the bot
      await manager.goto(`/${language}/app/bots/${botId}/channels`)
      await expect(manager.getByTestId('manager-gives')).toBeVisible()
      await manager.getByRole('button', { name: channels.add.title }).click()
      const form = manager.getByRole('dialog', { name: channels.add.title })
      await form.getByLabel(channels.add.channel).fill('@energy_channel')
      await form.getByLabel(channels.add.token).fill(TOKEN)
      await form.getByRole('button', { name: channels.add.submit }).click()
      await expect(manager.getByText(channels.add.added.replace('{channel}', '@energy_channel'))).toBeVisible()
      await noOverflow(manager)

      // A key of the bot's own, never shown again
      await manager.goto(`/${language}/app/bots/${botId}/keys`)
      await manager.getByLabel(text.key, { exact: true }).fill(KEY)
      await manager.getByRole('button', { name: text.save }).click()
      await expect(manager.getByText(text.kept)).toBeVisible()
      expect(await manager.content()).not.toContain(KEY)
      expect(await (await manager.request.get(`/api/bots/${botId}/keys`)).text()).not.toContain(KEY)
      await noOverflow(manager)

      // The bot published under the owner's name, and taken out
      await manager.goto(`/${language}/app/bots/${botId}/library`)
      await expect(manager.getByTestId('manager-publish')).toBeVisible()
      const switchOf = manager.getByRole('checkbox', { name: library.publish.switch, exact: true })
      await switchOf.click()
      await manager
        .getByTestId('first-publishing')
        .getByRole('button', { name: library.publish.first.publish, exact: true })
        .click()
      await expect(manager.getByText(library.publish.status.public, { exact: true })).toBeVisible()
      const shown = (await (await manager.request.get(`/api/bots-library/bots/${botId}`)).json()) as {
        author: { name: string } | null
      }
      expect(shown.author?.name).toBe('Ada Lovelace')
      await noOverflow(manager)
      await switchOf.click()
      await expect(manager.getByText(library.publish.status.off, { exact: true })).toBeVisible()
      expect((await manager.request.get(`/api/bots-library/bots/${botId}`)).status()).toBe(404)

      // The owner is told of each, and sees who gave what, with no value
      const told = (await (await page.request.post('/api/notifications/search', { data: {} })).json()) as {
        items: { kind: string; params: Record<string, string> }[]
      }
      const acts = told.items.filter(({ kind }) => kind === 'shared.manager_acted').map(({ params }) => params['act'])
      expect(acts).toEqual(
        expect.arrayContaining(['channel_added', 'token_given', 'key_given', 'published', 'taken_out'])
      )
      expect(JSON.stringify(told)).not.toContain(KEY)
      expect(JSON.stringify(told)).not.toContain(TOKEN)
      await page.goto(`/${language}/app/bots/${botId}/channels`)
      await expect(page.getByTestId('gifts')).toContainText(masked(managerAccount.email))
      await expect(page.getByTestId('gifts')).toContainText('@energy_channel')
      await noOverflow(page)
      await page.goto(`/${language}/app/bots/${botId}/keys`)
      await expect(page.getByTestId('gifts')).toContainText(masked(managerAccount.email))

      // The owner ends the access: the manager's next request is of a bot that is not there, and what they gave stays
      const { id: managerId } = (await (await manager.request.get('/api/account')).json()) as { id: string }
      expect((await page.request.delete(`/api/bots/${botId}/guests/${managerId}`)).status()).toBe(200)
      expect((await manager.request.put(`/api/bots/${botId}/keys/tavily`, { data: { key: KEY } })).status()).toBe(404)
      expect((await manager.request.get(`/api/bots/${botId}`)).status()).toBe(404)
      const kept = (await (await page.request.get(`/api/bots/${botId}/keys`)).json()) as {
        keys: { provider: string }[]
      }
      expect(kept.keys.map(({ provider }) => provider)).toEqual(['tavily'])
      expect((await manager.goto(`/${language}/app/bots/${botId}`))?.status()).toBe(404)
    })

    test('lets a manager neither share the bot nor change anybody’s access, and an editor not even the channels', async ({
      browser,
      page
    }) => {
      await signedInAccount(page, language)
      const botId = await makeBot(page, language, 'Managed news')
      const manager = await (await browser.newContext()).newPage()
      const managerAccount = await signedInAccount(manager, language)
      const editor = await (await browser.newContext()).newPage()
      const editorAccount = await signedInAccount(editor, language)
      // The Free plan shares a bot with one person (task 22.5): the owner is given room for two, as an admin would
      const email = (await (await page.request.get('/api/account')).json()) as { email: string }
      expect((await page.request.post(`${ADMIN_URL}/?raiseGuestsOf=${encodeURIComponent(email.email)}`)).status()).toBe(
        204
      )
      for (const [reader, account, access] of [
        [manager, managerAccount, 'manager'],
        [editor, editorAccount, 'editor']
      ] as const) {
        const invited = await page.request.post(`/api/bots/${botId}/invitations`, {
          data: { email: account.email, access }
        })
        const { link } = (await invited.json()) as { link: string }
        await reader.goto(new URL(link).pathname)
        await reader.getByRole('button', { name: messages[language].Invitations.accept, exact: true }).click()
        await expect(reader).toHaveURL(new RegExp(`/${language}/app/bots/${botId}$`))
      }
      const { id: editorId } = (await (await editor.request.get('/api/account')).json()) as { id: string }

      expect(
        (
          await manager.request.post(`/api/bots/${botId}/invitations`, {
            data: { email: 'x@example.com', access: 'viewer' }
          })
        ).status()
      ).toBe(403)
      expect(
        (await manager.request.put(`/api/bots/${botId}/guests/${editorId}`, { data: { access: 'manager' } })).status()
      ).toBe(403)
      expect((await manager.request.delete(`/api/bots/${botId}`)).status()).toBe(403)
      // An editor sees the channels without a form, and the manager with one
      await editor.goto(`/${language}/app/bots/${botId}/channels`)
      await expect(editor.getByRole('button', { name: channels.add.title })).toHaveCount(0)
      await expect(editor.getByTestId('manager-gives')).toHaveCount(0)
      await manager.goto(`/${language}/app/bots/${botId}/channels`)
      await expect(manager.getByRole('button', { name: channels.add.title })).toBeVisible()
      await noOverflow(manager)
    })
  })
}
