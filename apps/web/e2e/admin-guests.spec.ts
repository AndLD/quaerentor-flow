import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { makeBot, noOverflow } from './support/bots'
import { messages } from '../src/i18n/messages'

// Task 22.5: an admin sees the guests of a bot on its page and the bots shared with a user on the user's page, and ends an access as the owner would: the guest finds the
// bot gone, and is told. Three accounts, each in a browser of their own; the sharing itself goes through the API, as the window that does it is 22.4's.

for (const language of ['uk', 'en'] as const) {
  const text = messages[language].AdminGuests

  test(`an admin sees who a bot is shared with and ends an access (${language})`, async ({ browser, page }) => {
    test.slow()
    await adminOf(page, language, ['bots.view', 'bots.manage', 'users.view'])
    const owner = await (await browser.newContext()).newPage()
    await signedInAccount(owner, language)
    const botId = await makeBot(owner, language, 'Shared news')
    const guest = await (await browser.newContext()).newPage()
    const guestAccount = await signedInAccount(guest, language)
    const invited = await owner.request.post(`/api/bots/${botId}/invitations`, {
      data: { email: guestAccount.email, access: 'editor' }
    })
    expect(invited.status()).toBe(201)
    const { invitation } = (await invited.json()) as { invitation: { id: string } }
    expect((await guest.request.post(`/api/invitations/${invitation.id}/accept`)).status()).toBe(200)
    const { id: guestId } = (await (await guest.request.get('/api/account')).json()) as { id: string }

    // The page of the bot lists its guests, with the access of each
    await page.goto(`/${language}/admin/bots/${botId}`)
    const guests = page.getByRole('region', { name: text.guestsTitle })
    await expect(guests.getByRole('link', { name: guestAccount.email })).toBeVisible()
    await expect(guests.getByText(text.access.editor)).toBeVisible()
    await noOverflow(page)
    await page.setViewportSize({ width: 360, height: 800 })
    await expect(guests.getByRole('button', { name: text.endFor.replace('{who}', guestAccount.email) })).toBeVisible()
    await noOverflow(page)
    await page.setViewportSize({ width: 1280, height: 800 })

    // The page of the guest lists the bot that is shared with them
    await page.goto(`/${language}/admin/users/${guestId}`)
    const shared = page.getByRole('region', { name: text.sharedTitle })
    await expect(shared.getByRole('link', { name: 'Shared news' })).toBeVisible()
    await expect(shared.getByText(text.access.editor)).toBeVisible()
    await noOverflow(page)

    // The admin ends the access: the guest finds the bot gone, and the page says that nobody has it now
    await page.goto(`/${language}/admin/bots/${botId}`)
    await guests.getByRole('button', { name: text.endFor.replace('{who}', guestAccount.email) }).click()
    await expect(guests.getByText(text.noGuests)).toBeVisible()
    expect((await guest.request.get(`/api/bots/${botId}`)).status()).toBe(404)
    expect((await owner.request.get(`/api/bots/${botId}`)).status()).toBe(200)
    await page.goto(`/${language}/admin/users/${guestId}`)
    await expect(page.getByRole('region', { name: text.sharedTitle }).getByText(text.noShared)).toBeVisible()
    await noOverflow(page)
    await owner.context().close()
    await guest.context().close()
  })
}
