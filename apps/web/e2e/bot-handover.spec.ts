import { expect, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'

// Task 22.6: the owner of a bot hands it over, with the service sending no email at all (it sends none until 16.7): the window says what goes and what
// does not, the owner copies the link of the offer, the other person accepts it by the link and finds a paused bot that is theirs, which they resume. The
// former owner stays as an editor, and has no share window, no delete and no handover any more.

for (const language of ['uk', 'en'] as const) {
  const sharing = messages[language].Sharing
  const handover = sharing.window.handover
  const card = messages[language].Invitations
  const bots = messages[language].Bots

  test.describe(`a bot handed over in ${language}`, () => {
    test('is offered in the window, taken over by the copied link, paused, and resumed by its new owner; the former owner stays as an editor', async ({
      browser,
      page
    }) => {
      const owner = await signedInAccount(page, language)
      const botId = await makeBot(page, language, 'Handover news')
      const taker = await (await browser.newContext()).newPage()
      const takerAccount = await signedInAccount(taker, language)

      // The owner's window says what goes with the bot and what does not, and that no email goes out, before anything is sent
      await page.goto(`/${language}/app/bots/${botId}`)
      await page.getByTestId('share-open').click()
      const window = page.getByRole('dialog')
      await expect(window.getByRole('heading', { name: handover.title })).toBeVisible()
      await expect(window.getByText(handover.goes)).toBeVisible()
      await expect(window.getByText(handover.stays)).toBeVisible()
      await expect(window.getByTestId('handover-email-notice')).toHaveText(handover.noEmail)
      await window.locator('input[name="email"]').last().fill(takerAccount.email)
      await window.locator('select[name="keeps"]').selectOption('editor')
      await window.getByRole('button', { name: handover.send, exact: true }).click()
      const made = window.getByTestId('handover-made')
      await expect(made).toContainText(handover.madeNoEmail.replace('{email}', takerAccount.email))
      const link = (await made.getByTestId('invitation-link').inputValue()).replace(/^https?:\/\/[^/]+/u, '')
      // The offer waits in the list of the invitations, as the offer of the bot
      await expect(window.getByTestId('invitations').getByRole('listitem')).toHaveCount(1)
      await noOverflow(page)
      await window.getByRole('button', { name: sharing.window.close, exact: true }).last().click()

      // The other person is told in the cabinet, opens the link and takes the bot over
      await taker.goto(`/${language}/app`)
      await expect(taker.getByTestId('my-invitations')).toBeVisible()
      await taker.goto(link)
      await expect(taker.getByTestId('handover-keeps')).toBeVisible()
      await noOverflow(taker)
      await taker.getByRole('button', { name: card.acceptOwner, exact: true }).click()
      await expect(taker).toHaveURL(new RegExp(`/${language}/app/bots/${botId}$`))

      // The bot is theirs, and paused until they give their own tokens and keys and resume it
      await expect(taker.getByTestId('standing-note')).toHaveCount(0)
      await expect(taker.getByTestId('share-open')).toBeVisible()
      await expect(taker.getByText(bots.pausedBy.handover)).toBeVisible()
      await taker
        .getByRole('region', { name: bots.control.title })
        .getByRole('button', { name: bots.control.resume })
        .click()
      await expect(
        taker.getByRole('region', { name: bots.stateLabel }).getByText(bots.state.active, { exact: true })
      ).toBeVisible()

      // The former owner is an editor now: the note says whose bot it is, and neither the window nor the delete is theirs
      await page.goto(`/${language}/app/bots/${botId}`)
      await expect(page.getByTestId('standing-note')).toBeVisible()
      await expect(page.getByTestId('share-open')).toHaveCount(0)
      await expect(page.getByRole('button', { name: bots.delete.button })).toHaveCount(0)
      await noOverflow(page)
      expect(owner.email).not.toBe(takerAccount.email)
    })

    test('is refused with what does not fit the plan of the other person, and the offer waits', async ({
      browser,
      page
    }) => {
      await signedInAccount(page, language)
      const botId = await makeBot(page, language, 'Too big')
      const taker = await (await browser.newContext()).newPage()
      const takerAccount = await signedInAccount(taker, language)
      // The other person has a bot already, and the Free plan has room for one
      await makeBot(taker, language, 'Their own')
      const offered = await page.request.post(`/api/bots/${botId}/handover`, {
        data: { email: takerAccount.email, keeps: 'none' }
      })
      const { link } = (await offered.json()) as { link: string }

      await taker.goto(new URL(link).pathname)
      await taker.getByRole('button', { name: card.acceptOwner, exact: true }).click()

      await expect(taker.getByTestId('handover-passes')).toContainText(card.limits.bots)
      await expect(taker.getByText(messages[language].Errors.handoverDoesNotFit)).toBeVisible()
      await expect(taker).toHaveURL(/\/app\/invitations\//u)
      await noOverflow(taker)
    })
  })
}
