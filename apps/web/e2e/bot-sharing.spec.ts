import { expect, type Page, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { ADMIN_URL } from './support/ports'
import { makeBot, noOverflow } from './support/bots'
import { logLinesSince, logMark } from './support/server-log'
import { messages } from '../src/i18n/messages'

// Task 22.4: the owner of a bot shares it in a window of its page, with the service sending no email at all (it sends none until 16.7): the window says so,
// the owner copies the link of each invitation and the person accepts by it. An editor and a viewer then open every page of the bot, with no request refused
// in the log and no button that they may not press; two browsers save one bot, and the one who comes second is told who saved before and shown what.

/** The pages of a bot, by the last part of their address; the first is the bot's own page. */
const PAGES = ['', 'channels', 'search', 'sources', 'items', 'post', 'schedule', 'library', 'keys', 'runs'] as const

const masked = (email: string): string => `${email.slice(0, 1)}***@e***.com`

/** The Free plan shares a bot with one person (task 22.5): an owner who shares with two is given room for more, as an admin would. */
async function roomForGuests(page: Page, email: string): Promise<void> {
  const raised = await page.request.post(`${ADMIN_URL}/?raiseGuestsOf=${encodeURIComponent(email)}`)
  expect(raised.status()).toBe(204)
}

/** Watches the answers of the API that the page itself asks for: none may be a refusal. */
function refusalsOf(page: Page): string[] {
  const refused: string[] = []
  page.on('response', (response) => {
    if (response.url().includes('/api/') && response.status() >= 400) {
      refused.push(`${String(response.status())} ${response.request().method()} ${new URL(response.url()).pathname}`)
    }
  })
  return refused
}

/** Opens every page of the bot, and says what it finds: the page is read, and says no word of an error. */
async function openEveryPage(page: Page, language: 'uk' | 'en', botId: string): Promise<void> {
  const error = messages[language].Error.title
  for (const part of PAGES) {
    await page.goto(`/${language}/app/bots/${botId}${part === '' ? '' : `/${part}`}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('heading', { name: error })).toHaveCount(0)
    await expect(page.getByTestId('standing-note')).toBeVisible()
    await noOverflow(page)
  }
}

for (const language of ['uk', 'en'] as const) {
  const sharing = messages[language].Sharing
  const invite = sharing.window.invite

  test.describe(`a bot shared with an editor and a viewer in ${language}`, () => {
    test('is shared in the window, accepted by the copied links, and every page of it opens as its reader may use it', async ({
      browser,
      page
    }) => {
      const owner = await signedInAccount(page, language)
      await roomForGuests(page, owner.email)
      const botId = await makeBot(page, language, 'Shared news')
      const editor = await (await browser.newContext()).newPage()
      const editorAccount = await signedInAccount(editor, language)
      const viewer = await (await browser.newContext()).newPage()
      const viewerAccount = await signedInAccount(viewer, language)

      // The owner's page has the window: it says what each access allows and that no email goes out, before anything is sent
      await page.goto(`/${language}/app/bots/${botId}`)
      await expect(page.getByTestId('standing-note')).toHaveCount(0)
      await page.getByTestId('share-open').click()
      const window = page.getByRole('dialog')
      await expect(window.getByTestId('access-explained')).toContainText(sharing.window.access.viewerWhat.slice(0, 20))
      await expect(window.getByTestId('settings-whole')).toBeVisible()
      await expect(window.getByTestId('email-notice')).toHaveText(invite.noEmail)
      await noOverflow(page)

      const links: Record<string, string> = {}
      for (const [account, access] of [
        [editorAccount, 'editor'],
        [viewerAccount, 'viewer']
      ] as const) {
        await window.locator('input[name="email"]').first().fill(account.email)
        await window.locator('select[name="access"]').first().selectOption(access)
        await window.getByRole('button', { name: invite.send, exact: true }).click()
        // It never says that an email was sent: it asks the owner to send the link, which the window shows to be copied
        const made = window.getByTestId('invited')
        await expect(made).toContainText(invite.madeNoEmail.replace('{email}', account.email))
        links[access] = (await made.getByTestId('invitation-link').inputValue()).replace(/^https?:\/\/[^/]+/u, '')
      }
      await expect(window.getByTestId('invitations').getByRole('listitem')).toHaveCount(2)
      await window.getByTestId('show-link').first().click()
      await expect(window.getByTestId('invitation-link').last()).toHaveValue(/\/app\/invitations\//u)
      await window.getByRole('button', { name: sharing.window.close, exact: true }).last().click()

      // The people accept by the links: the invitations are listed to them as well, for a person who never saw the email
      await editor.goto(`/${language}/app`)
      await expect(editor.getByTestId('my-invitations')).toContainText(masked(owner.email))
      await editor.goto(links['editor'] ?? '')
      await editor.getByRole('button', { name: messages[language].Invitations.accept, exact: true }).click()
      await expect(editor).toHaveURL(new RegExp(`/${language}/app/bots/${botId}$`))
      await viewer.goto(links['viewer'] ?? '')
      await viewer.getByRole('button', { name: messages[language].Invitations.accept, exact: true }).click()
      await expect(viewer).toHaveURL(new RegExp(`/${language}/app/bots/${botId}$`))

      // The owner sees how many it is shared with, and each guest in the window
      await page.goto(`/${language}/app/bots`)
      await expect(page.getByTestId('shared-with-count')).toBeVisible()
      await page.goto(`/${language}/app/bots/${botId}`)
      await expect(page.getByTestId('guest-count')).toContainText('2')

      for (const [reader, access] of [
        [editor, 'editor'],
        [viewer, 'viewer']
      ] as const) {
        const refused = refusalsOf(reader)
        const mark = logMark()

        await openEveryPage(reader, language, botId)
        await reader.goto(`/${language}/app/bots`)
        await expect(reader.getByTestId('shared-bots')).toContainText(masked(owner.email))

        expect(refused).toEqual([])
        expect(logLinesSince(mark, 'The API answered')).toEqual([])

        // The bot is the owner's: its note says so, and the guest may leave, not delete it
        await reader.goto(`/${language}/app/bots/${botId}`)
        await expect(reader.getByTestId('standing-note')).toContainText(masked(owner.email))
        await expect(reader.getByRole('button', { name: messages[language].Bots.delete.button })).toHaveCount(0)
        await expect(reader.getByRole('button', { name: sharing.leave.button })).toBeVisible()
        await expect(reader.getByTestId('share-open')).toHaveCount(0)

        // Where the bot posts and with what token is the owner's: the channels are shown with the reason, and no form
        await reader.goto(`/${language}/app/bots/${botId}/channels`)
        await expect(reader.getByText(sharing.guest.channelsOwnerOnly)).toBeVisible()
        await expect(reader.getByRole('button', { name: messages[language].Bots.channels.add.title })).toHaveCount(0)

        // The keys are the owner's
        await reader.goto(`/${language}/app/bots/${botId}/keys`)
        await expect(reader.getByTestId('keys-owner-only-page')).toBeVisible()

        // The settings: an editor has the form to save; a viewer has the same as text, with nothing to press
        await reader.goto(`/${language}/app/bots/${botId}/schedule`)
        const save = reader.getByRole('button', { name: messages[language].Bots.setup.save, exact: true })
        if (access === 'editor') {
          await expect(save).toBeVisible()
        } else {
          await expect(save).toHaveCount(0)
          await expect(reader.getByRole('textbox').first()).toBeDisabled()
        }
        await expect(reader.getByTestId('saved-by')).toHaveCount(0)
      }

      // The page of the settings says who saved last, to the guest as to the owner
      await viewer.goto(`/${language}/app/bots/${botId}`)
      await expect(viewer.getByTestId('saved-by')).toContainText(masked(owner.email))
    })

    test('refuses the save of the one who comes second, and tells them who saved, what, and keeps what they wrote', async ({
      browser,
      page
    }) => {
      const owner = await signedInAccount(page, language)
      const botId = await makeBot(page, language, 'Shared news')
      const editor = await (await browser.newContext()).newPage()
      const editorAccount = await signedInAccount(editor, language)
      const invited = await page.request.post(`/api/bots/${botId}/invitations`, {
        data: { email: editorAccount.email, access: 'editor' }
      })
      const { link } = (await invited.json()) as { link: string }
      await editor.goto(new URL(link).pathname)
      await editor.getByRole('button', { name: messages[language].Invitations.accept, exact: true }).click()
      await expect(editor).toHaveURL(new RegExp(`/${language}/app/bots/${botId}$`))

      // Both open the same version of the schedule
      const label = messages[language].Bots.setup.editor.schedule
      await page.goto(`/${language}/app/bots/${botId}/schedule`)
      await editor.goto(`/${language}/app/bots/${botId}/schedule`)
      await expect(page.getByRole('heading', { name: label })).toBeVisible()
      const time = (reader: Page): ReturnType<Page['getByRole']> => reader.getByRole('textbox').first()
      const save = (reader: Page): ReturnType<Page['getByRole']> =>
        reader.getByRole('button', { name: messages[language].Bots.setup.save, exact: true })

      await time(page).fill('09:30')
      await save(page).click()
      await expect(page.getByText(messages[language].Bots.setup.saved)).toBeVisible()

      await time(editor).fill('18:45')
      await save(editor).click()

      const note = editor.getByTestId('newer-note')
      await expect(note).toBeVisible()
      await expect(note.getByTestId('saved-by')).toContainText(masked(owner.email))
      // What the editor wrote stays in the form, and the newer settings are there to look at
      await expect(time(editor)).toHaveValue('18:45')
      await note.getByTestId('newer-open').click()
      await expect(note.getByTestId('newer-settings')).toContainText('09:30')
      await noOverflow(editor)
      // Nothing of the editor's was saved, nothing of the owner's lost
      const saved = (await (await page.request.get(`/api/bots/${botId}`)).json()) as {
        configuration: { schedule: { times: string[] } }
      }
      expect(saved.configuration.schedule.times).toContain('09:30')
      expect(saved.configuration.schedule.times).not.toContain('18:45')
    })

    test('lets a guest leave after a question, and brings one whose access ended to the list with the reason', async ({
      browser,
      page
    }) => {
      const owner = await signedInAccount(page, language)
      await roomForGuests(page, owner.email)
      const botId = await makeBot(page, language, 'Shared news')
      const guest = await (await browser.newContext()).newPage()
      const guestAccount = await signedInAccount(guest, language)
      const other = await (await browser.newContext()).newPage()
      const otherAccount = await signedInAccount(other, language)
      for (const [reader, account] of [
        [guest, guestAccount],
        [other, otherAccount]
      ] as const) {
        const invited = await page.request.post(`/api/bots/${botId}/invitations`, {
          data: { email: account.email, access: 'viewer' }
        })
        const { link } = (await invited.json()) as { link: string }
        await reader.goto(new URL(link).pathname)
        await reader.getByRole('button', { name: messages[language].Invitations.accept, exact: true }).click()
        await expect(reader).toHaveURL(new RegExp(`/${language}/app/bots/${botId}$`))
      }

      // The owner ends the access of one while their page is open: it leads to the list, with the reason
      const { id: endedId } = (await (await guest.request.get('/api/account')).json()) as { id: string }
      expect((await page.request.delete(`/api/bots/${botId}/guests/${endedId}`)).status()).toBe(200)
      await expect(async () => {
        await guest.evaluate(() => window.dispatchEvent(new Event('focus')))
        await expect(guest).toHaveURL(/\/app\/bots\?ended=1/u, { timeout: 2000 })
      }).toPass()
      await expect(guest.getByTestId('ended-notice')).toHaveText(messages[language].Sharing.ended.ended)
      await noOverflow(guest)

      // The other leaves, after a question: nothing is sent until they say yes
      const stays = other
      await stays.goto(`/${language}/app/bots/${botId}`)
      await stays.getByRole('button', { name: sharing.leave.button }).click()
      await expect(stays.getByRole('group')).toBeVisible()
      expect((await stays.request.get(`/api/bots/${botId}`)).status()).toBe(200)
      await stays.getByRole('button', { name: sharing.leave.yes }).click()
      await expect(stays).toHaveURL(new RegExp(`/${language}/app/bots\\?left=1`))
      await expect(stays.getByTestId('ended-notice')).toHaveText(messages[language].Sharing.ended.left)
      expect((await stays.request.get(`/api/bots/${botId}`)).status()).toBe(404)
    })
  })
}
