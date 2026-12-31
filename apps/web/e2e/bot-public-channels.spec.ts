import { type APIRequestContext, expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, createAccount, signInThroughApi } from './support/account'
import { makeBot, withLiveChannels } from './support/bots'
import { fitsDevice } from './support/device-width'
import { expectUsableOnPhone, PHONE_WIDTH } from './support/phone'

// The Telegram channels that a bot's owner shows on its public page (I-243), by the page: the switches in the cabinet, the update that makes the public
// see them, the button on the public page (near the top, on a phone too), the press that is counted and leads on, and the switch that hides a channel
// at once. The press is read from the API, since the browser would go on to Telegram. In three languages, at the phone's width and on the desktop.

const LANGUAGES = ['uk', 'en', 'ru'] as const satisfies readonly AccountLanguage[]
const INVITE = 'https://t.me/+EndToEndInvite01'

/** The page fits the screen, and on a phone everything is large enough to press and nothing lies under another. */
async function expectFits(page: Page, where: string): Promise<void> {
  expect(await fitsDevice(page), `${where} fits the screen`).toBe(true)
  if ((page.viewportSize()?.width ?? 0) <= PHONE_WIDTH + 25) await expectUsableOnPhone(page, where)
}

/** A bot of the person with two live channels of Telegram, one by a public name and one private, and published in the library with the author's name. */
async function botWithChannels(page: Page, language: AccountLanguage, label: string): Promise<string> {
  const account = await createAccount(page.request, language, { label })
  await signInThroughApi(page, account)
  expect((await page.request.patch('/api/account', { data: { name: 'Ada Lovelace' } })).ok()).toBe(true)
  const id = await makeBot(page, language, `Channels ${label}`)
  await withLiveChannels(page, id)
  expect((await page.request.put(`/api/bots/${id}/profile`, { data: { published: true } })).ok()).toBe(true)
  return id
}

/** The channels that the public sees of a bot, by the open route of the API: the page of the library is the service's one state, which its own spec reads. */
const shownOf = async (guest: APIRequestContext, id: string): Promise<{ id: string; name: string; join: string }[]> => {
  const answer = await guest.get(`/api/bots-library/bots/${id}`)
  expect(answer.status(), 'the bot is public').toBe(200)
  return ((await answer.json()) as { channels: { id: string; name: string; join: string }[] }).channels
}

for (const language of LANGUAGES) {
  const text = messages[language].Bots.library
  const channels = text.channels
  const differences = messages[language].LibraryDifference

  test.describe(`the channels on the public page of a bot in ${language}`, () => {
    test('are switched on in the cabinet, reach the page with the update, count a press, and are hidden at once by the switch', async ({
      page,
      browser
    }) => {
      const id = await botWithChannels(page, language, 'switch')
      const guest = (await browser.newContext()).request
      // Nothing is shown while nothing is chosen
      expect(await shownOf(guest, id)).toEqual([])

      // The cabinet offers both, off at first
      await page.goto(`/${language}/app/bots/${id}/library`)
      const card = page.getByTestId('public-channels')
      await expect(card.getByRole('checkbox')).toHaveCount(2)
      for (const box of await card.getByRole('checkbox').all()) await expect(box).not.toBeChecked()
      await expectFits(page, 'the page of the library with the channels off')

      // The channel with a public name needs nothing; the private one needs a name and a link of Telegram, which are checked before they are sent
      await page.getByTestId('public-channel-news').getByRole('checkbox').check()
      await page.getByTestId('public-channel-club').getByRole('checkbox').check()
      await expect(page.getByText(channels.everyoneSees).first()).toBeVisible()
      await page.getByLabel(channels.link).fill('https://evil.example/+x')
      await page.getByRole('button', { name: channels.save, exact: true }).click()
      await expect(page.getByText(channels.linkRefused)).toBeVisible()
      await page.getByLabel(channels.link).fill(INVITE)
      await page.getByRole('button', { name: channels.save, exact: true }).click()
      await expect(page.getByText(channels.nameNeeded)).toBeVisible()
      await page.getByTestId('public-channel-club').getByLabel(channels.name).fill('The club')
      await page.getByRole('button', { name: channels.save, exact: true }).click()
      await expect(page.getByText(text.saved)).toBeVisible()
      await expect(page.getByTestId('public-channel-presses-club')).toContainText('0')
      await expectFits(page, 'the page of the library with the channels on')

      // Switching on is a change the public sees: the page says what differs, and the public sees nothing until the update
      await expect(page.getByTestId('snapshot-differs')).toContainText(differences['public-channels'])
      expect(await shownOf(guest, id)).toEqual([])
      await page.getByRole('button', { name: text.snapshot.update, exact: true }).click()
      await expect(page.getByTestId('snapshot-upToDate')).toBeVisible()

      // The public sees both by their names, each with the address of the service's button, and nothing of the invitation link or of the address of the private channel
      const shown = await shownOf(guest, id)
      expect(shown.map(({ id: channel, name }) => [channel, name])).toEqual([
        ['news', '@energy_news_channel'],
        ['club', 'The club']
      ])
      const everything = await (await guest.get(`/api/bots-library/bots/${id}`)).text()
      expect(everything).not.toContain('EndToEndInvite01')
      expect(everything).not.toContain('7654321098')
      expect(shown[0]?.join).toBe(`/api/bots-library/bots/${id}/channels/news/join`)

      // The press counts once and leads to the link stored for the channel; a crawler is not counted
      const pressed = await guest.get(shown[0]?.join ?? '', { maxRedirects: 0 })
      expect(pressed.status()).toBe(302)
      expect(pressed.headers()['location']).toBe('https://t.me/energy_news_channel')
      const crawled = await guest.get(shown[0]?.join ?? '', {
        maxRedirects: 0,
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }
      })
      expect(crawled.status()).toBe(302)
      await page.goto(`/${language}/app/bots/${id}/library`)
      await expect(page.getByTestId('public-channel-presses-news')).toContainText('1')

      // Switching one off hides it at once, with no update; the other stays
      await page.getByTestId('public-channel-club').getByRole('checkbox').uncheck()
      await page.getByRole('button', { name: channels.save, exact: true }).click()
      await expect(page.getByText(text.saved)).toBeVisible()
      expect((await shownOf(guest, id)).map(({ id: channel }) => channel)).toEqual(['news'])
      expect((await guest.get(`/api/bots-library/bots/${id}/channels/club/join`, { maxRedirects: 0 })).status()).toBe(
        404
      )
    })

    test('say, for a bot published with no author’s name, that its channel may tell who the author is', async ({
      page
    }) => {
      const id = await botWithChannels(page, language, 'anonymous')
      expect((await page.request.put(`/api/bots/${id}/profile`, { data: { anonymous: true } })).ok()).toBe(true)

      await page.goto(`/${language}/app/bots/${id}/library`)

      await expect(page.getByTestId('channels-anonymous')).toBeVisible()
      await expectFits(page, 'the page of the library of an anonymous bot')
    })
  })
}
