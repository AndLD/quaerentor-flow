import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makePublishingBot, sentBy } from './support/bots'

// Exit criterion of phase 22: an editor of a bot changes what it posts and runs it, the post goes to the owner's channel with the owner's token, and the run
// counts against the owner's plan and not the editor's.

interface Template {
  footer: { text: string; style: string }[]
}
interface Destination {
  template: Template
}

for (const language of ['uk', 'en'] as const) {
  test.describe(`a bot that an editor runs, in ${language}`, () => {
    test('posts to the owner’s channel what the editor changed, and counts the run against the owner’s plan', async ({
      browser,
      page
    }) => {
      await signedInAccount(page, language)
      const { id, token } = await makePublishingBot(page, language)
      const editor = await (await browser.newContext()).newPage()
      const editorAccount = await signedInAccount(editor, language)

      // The owner invites the editor, who accepts by the link
      const invited = await page.request.post(`/api/bots/${id}/invitations`, {
        data: { email: editorAccount.email, access: 'editor' }
      })
      expect(invited.status()).toBe(201)
      const { link } = (await invited.json()) as { link: string }
      const opened = await editor.request.post('/api/invitations/open', {
        data: { token: decodeURIComponent(new URL(link).pathname.split('/').pop() ?? '').replaceAll('~', '.') }
      })
      const { id: invitationId } = (await opened.json()) as { id: string }
      expect((await editor.request.post(`/api/invitations/${invitationId}/accept`)).status()).toBe(200)
      const before = await usedBy(page)

      // The editor changes the footer of the post, which the owner's channel gets, and runs the bot
      const bot = (await (await editor.request.get(`/api/bots/${id}`)).json()) as {
        version: number
        configuration: { destinations: Destination[] }
      }
      const [destination] = bot.configuration.destinations
      const changed = {
        ...bot.configuration,
        destinations: [
          { ...destination, template: { ...destination?.template, footer: [{ text: '#editor', style: 'plain' }] } }
        ]
      }
      expect(
        (
          await editor.request.put(`/api/bots/${id}`, { data: { version: bot.version, configuration: changed } })
        ).status()
      ).toBe(200)
      expect((await editor.request.post(`/api/bots/${id}/runs`)).status()).toBe(200)

      await expect.poll(() => sentBy(page, token), { timeout: 30_000 }).toHaveLength(1)
      const [post = ''] = await sentBy(page, token)
      expect(post).toMatch(/\n\n#editor$/)
      // The run is the owner's: it counts against their runs of the 24 hours, and none against the editor's
      await expect.poll(() => usedBy(page), { timeout: 10_000 }).toBe(before + 1)
      expect(await usedBy(editor)).toBe(0)
    })
  })
}

/** The runs of the last 24 hours that the signed-in user's plan counts. */
async function usedBy(page: import('@playwright/test').Page): Promise<number> {
  const { runsUsed } = (await (await page.request.get('/api/account/limits')).json()) as { runsUsed: number }
  return runsUsed
}
