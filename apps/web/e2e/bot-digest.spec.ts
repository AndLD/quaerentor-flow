import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makePublishingBot, noOverflow, sentBy } from './support/bots'
import { ADMIN_URL } from './support/ports'

/** The service's own bot of the stubs (apps/api/test/e2e/support/backend.mjs). */
const SERVICE_TOKEN = '555:service-bot-of-the-specs'

const WORDS = {
  uk: {
    channels: 'Канали публікації',
    card: 'Дайджест у ваш приватний чат',
    join: 'Приєднати чат у Telegram',
    open: 'Відкрити Telegram',
    joined: 'Приєднано як @',
    on: 'Дайджест увімкнено',
    off: 'Дайджест вимкнено',
    switchOn: 'Увімкнути дайджест',
    switchOff: 'Вимкнути дайджест',
    run: 'Запустити зараз',
    title: 'Нова електростанція запрацювала',
    name: 'Energy news'
  },
  en: {
    channels: 'Publishing channels',
    card: 'Digest to your private chat',
    join: 'Join the chat in Telegram',
    open: 'Open Telegram',
    joined: 'Joined as @',
    on: 'The digest is on',
    off: 'The digest is off',
    switchOn: 'Switch the digest on',
    switchOff: 'Switch the digest off',
    run: 'Run now',
    title: 'A new power station has started working',
    name: 'Energy news'
  }
} as const

for (const language of ['uk', 'en'] as const) {
  const text = WORDS[language]

  test(`sends a bot's post to the private chat for good, beside its channel, and stops when it is switched off (${language})`, async ({
    page,
    request
  }) => {
    test.slow()
    await signedInAccount(page, language)
    const { id, token } = await makePublishingBot(page, language)
    await page.goto(`/${language}/app/bots/${id}`)
    await page.getByRole('link', { name: text.channels }).click()
    const card = page.getByRole('region', { name: text.card })

    // The chat is joined by one press of Start, as in the settings
    await card.getByRole('button', { name: text.join }).click()
    const chat = Math.floor(Math.random() * 1_000_000_000) + 1
    const username = `person_${String(chat)}`
    const link = await card.getByRole('link', { name: text.open }).getAttribute('href')
    const code = new URL(link ?? '').searchParams.get('start') ?? ''
    await request.get(`${ADMIN_URL}/?startChat=${String(chat)}&username=${username}&code=${code}`)
    await expect(card).toContainText(`${text.joined}${username}`, { timeout: 15_000 })
    await expect(card).toContainText(text.off)
    await noOverflow(page)

    await card.getByRole('button', { name: text.switchOn }).click()
    await expect(card).toContainText(text.on)
    await page.reload()
    await expect(page.getByRole('region', { name: text.card })).toContainText(text.on)

    // The next run goes to the channel with its token, and to the chat by the service's bot, under the name of the bot
    await page.goto(`/${language}/app/bots/${id}`)
    await page.getByRole('button', { name: text.run }).click()
    await expect.poll(() => sentBy(page, token), { timeout: 30_000 }).toHaveLength(1)
    await expect
      .poll(() => sentBy(page, SERVICE_TOKEN), { timeout: 30_000 })
      .toContainEqual(expect.stringContaining(text.title))
    const digest = (await sentBy(page, SERVICE_TOKEN)).find((body) => body.includes(text.title)) ?? ''
    expect(digest.startsWith(`<b>${text.name}</b>\n\n`)).toBe(true)

    // Switched off, the bot goes on to its channel alone
    await page.goto(`/${language}/app/bots/${id}/channels`)
    await page.getByRole('button', { name: text.switchOff }).click()
    await expect(page.getByRole('region', { name: text.card })).toContainText(text.off)
    expect((await (await page.request.get(`/api/bots/${id}`)).text()).includes('private-chat')).toBe(false)
  })
}
