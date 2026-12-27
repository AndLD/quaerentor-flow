import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'
import { messages } from '../src/i18n/messages'

// Task 22.3: the owner of a bot invites a person by their email and the person accepts, with the service sending no email at all (production sends none until
// 16.7): the answer to the owner says so, and the owner sends the link. Two users, each in a browser of their own. The window that the owner invites in is 22.4's: here
// the owner invites through the API and the person answers on the page of the link.

for (const language of ['uk', 'en'] as const) {
  const text = messages[language].Invitations

  test.describe(`an invitation to a bot in ${language}`, () => {
    test('is accepted by the person it was sent to through the owner’s link, and no one else finds it', async ({
      browser,
      page
    }) => {
      const owner = await signedInAccount(page, language)
      const botId = await makeBot(page, language, 'Shared news')
      const guest = await (await browser.newContext()).newPage()
      const guestAccount = await signedInAccount(guest, language)
      const stranger = await (await browser.newContext()).newPage()
      await signedInAccount(stranger, language)

      const invited = await page.request.post(`/api/bots/${botId}/invitations`, {
        data: { email: guestAccount.email, access: 'editor' }
      })
      expect(invited.status()).toBe(201)
      const { link, emailGoesOut } = (await invited.json()) as { link: string; emailGoesOut: boolean }
      // The service sends no email here: the answer says so, and the owner has the link to send
      expect(emailGoesOut).toBe(false)
      const path = new URL(link).pathname

      // Someone who is not signed in is sent to sign in, and comes back to the invitation after it
      const visitor = await (await browser.newContext()).newPage()
      await visitor.goto(path)
      await expect(visitor).toHaveURL(new RegExp(`/${language}/sign-in\\?next=.*app%2Finvitations%2F`))

      // Another account is told that the invitation is for someone else, with the address masked, and cannot answer it
      await stranger.goto(path)
      await expect(stranger.getByRole('heading', { name: text.otherTitle })).toBeVisible()
      await expect(
        stranger.getByText(text.other.replace('{address}', `${guestAccount.email.slice(0, 1)}***@e***.com`))
      ).toBeVisible()
      await expect(stranger.getByText(guestAccount.email)).toHaveCount(0)
      await expect(stranger.getByRole('button', { name: text.accept })).toHaveCount(0)
      await noOverflow(stranger)

      // The person it was sent to sees who invites them to what, and accepts
      await guest.goto(path)
      await expect(
        guest.getByRole('heading', {
          name: text.title.replace('{owner}', `${owner.email.slice(0, 1)}***@e***.com`).replace('{bot}', 'Shared news')
        })
      ).toBeVisible()
      await expect(guest.getByText(text.editorLead)).toBeVisible()
      await noOverflow(guest)
      await guest.getByRole('button', { name: text.accept, exact: true }).click()

      await expect(guest).toHaveURL(new RegExp(`/${language}/app/bots/${botId}$`))
      // The pages of a bot by what its reader may do are 22.4's: here the API shows that the bot is theirs to open, as an editor
      expect((await guest.request.get(`/api/bots/${botId}`)).status()).toBe(200)
      expect((await stranger.request.get(`/api/bots/${botId}`)).status()).toBe(404)
      // The link works once
      await guest.goto(path)
      await expect(guest.getByRole('heading', { name: text.goneTitle })).toBeVisible()
      await noOverflow(guest)
    })

    test('is declined by the person, who may refuse the owner’s invitations from then on', async ({
      browser,
      page
    }) => {
      await signedInAccount(page, language)
      const botId = await makeBot(page, language, 'Shared news')
      const guest = await (await browser.newContext()).newPage()
      const guestAccount = await signedInAccount(guest, language)
      const invited = await page.request.post(`/api/bots/${botId}/invitations`, {
        data: { email: guestAccount.email, access: 'viewer' }
      })
      const path = new URL(((await invited.json()) as { link: string }).link).pathname

      await guest.goto(path)
      await expect(guest.getByText(text.viewerLead)).toBeVisible()
      await guest.getByRole('checkbox').check()
      await guest.getByRole('button', { name: text.decline, exact: true }).click()

      await expect(guest.getByRole('heading', { name: text.declinedTitle })).toBeVisible()
      await expect(guest.getByText(text.declined)).toBeVisible()
      expect((await guest.request.get(`/api/bots/${botId}`)).status()).toBe(404)
      // A new invitation from the same owner is never shown to them, and the owner sees nothing of it
      const again = await page.request.post(`/api/bots/${botId}/invitations`, {
        data: { email: guestAccount.email, access: 'viewer' }
      })
      expect(again.status()).toBe(201)
      expect(
        ((await (await guest.request.get('/api/invitations')).json()) as { invitations: unknown[] }).invitations
      ).toEqual([])
    })
  })
}
