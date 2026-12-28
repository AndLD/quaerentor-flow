import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'
import { messages } from '../src/i18n/messages'

// Task 22.5: an editor of a bot shared with them may switch on to be told what goes wrong with it, in the settings of notifications; it is off at first, the owner has no switch,
// and a choice stays. The sharing goes through the API, as the window that does it is 22.4's.

for (const language of ['uk', 'en'] as const) {
  const text = messages[language].NotificationSettings.sharedBots

  test(`an editor switches on the notices of a shared bot, and the owner has no such switch (${language})`, async ({
    browser,
    page
  }) => {
    test.slow()
    await signedInAccount(page, language)
    const botId = await makeBot(page, language, 'Shared news')
    const editor = await (await browser.newContext()).newPage()
    const editorAccount = await signedInAccount(editor, language)
    const invited = await page.request.post(`/api/bots/${botId}/invitations`, {
      data: { email: editorAccount.email, access: 'editor' }
    })
    expect(invited.status()).toBe(201)
    const { invitation } = (await invited.json()) as { invitation: { id: string } }
    expect((await editor.request.post(`/api/invitations/${invitation.id}/accept`)).status()).toBe(200)
    const box = editor.getByRole('checkbox', { name: text.troubleOn.replace('{bot}', 'Shared news') })

    // Off at first, and kept once it is on
    await editor.goto(`/${language}/app/settings/notifications`)
    await expect(editor.getByRole('heading', { name: text.title })).toBeVisible()
    await expect(box).not.toBeChecked()
    await box.click()
    await expect(box).toBeChecked()
    await editor.reload()
    await expect(box).toBeChecked()
    await noOverflow(editor)
    await editor.setViewportSize({ width: 360, height: 800 })
    await expect(box).toBeVisible()
    await noOverflow(editor)

    // The owner has no such switch: what goes wrong with their own bot is told to them already
    await page.goto(`/${language}/app/settings/notifications`)
    await expect(page.getByRole('heading', { name: text.title })).toHaveCount(0)
    expect(
      (await page.request.put(`/api/notifications/shared-bots/${botId}`, { data: { trouble: true } })).status()
    ).toBe(404)
    await editor.context().close()
  })
}
