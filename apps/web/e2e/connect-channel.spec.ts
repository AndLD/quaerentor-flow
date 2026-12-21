import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'
import { ADMIN_URL } from './support/ports'

const WORDS = {
  en: {
    card: 'Connect a channel in Telegram',
    join: 'Join my Telegram',
    open: 'Open Telegram',
    make: 'Make a new bot in Telegram',
    made: 'Your bot is ready.',
    yes: 'Yes, I have one',
    add: 'Add the bot to my channel',
    connected: (title: string) => `“${title}” is connected.`,
    another: 'Choose another',
    question: 'Do you already have a channel?'
  },
  uk: {
    card: 'Підключити канал у Telegram',
    join: 'Приєднати мій Telegram',
    open: 'Відкрити Telegram',
    make: 'Створити нового бота в Telegram',
    made: 'Ваш бот готовий.',
    yes: 'Так, є',
    add: 'Додати бота в мій канал',
    connected: (title: string) => `«${title}» підключено.`,
    another: 'Вибрати інший',
    question: 'У вас уже є канал?'
  }
} as const

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  test(`makes a Telegram bot and connects a channel with nothing copied (${language})`, async ({
    page,
    context,
    request
  }) => {
    const words = WORDS[language]
    // Telegram's own pages open in a new tab, which the spec does not visit
    await context.route('https://t.me/**', (route) => route.fulfill({ body: '' }))
    const person = Math.floor(Math.random() * 1_000_000_000) + 1
    const managedId = Math.floor(Math.random() * 1_000_000_000) + 10_000
    const token = `${String(managedId)}:${'m'.repeat(35)}`
    const channel = -1_000_000_000_000 - Math.floor(Math.random() * 1_000_000_000)
    await signedInAccount(page, language)
    const id = await makeBot(page, language)
    await page.goto(`/${language}/app/bots/${id}/channels`)
    const card = page.getByRole('region', { name: words.card })

    await card.getByRole('button', { name: words.join }).click()
    const join = await card.getByRole('link', { name: words.open }).getAttribute('href')
    const code = new URL(join ?? '').searchParams.get('start') ?? ''
    await request.get(`${ADMIN_URL}/?startChat=${String(person)}&username=p${String(person)}&code=${code}`)

    const make = card.getByRole('link', { name: words.make })
    await expect(make).toBeVisible({ timeout: 15_000 })
    expect(await make.getAttribute('href')).toContain('https://t.me/newbot/flow_e2e_bot/qf_')
    await make.click()
    await request.get(`${ADMIN_URL}/?makeBot=${String(person)}&id=${String(managedId)}&token=${token}`)
    await expect(card.getByText(words.made)).toBeVisible({ timeout: 15_000 })
    await noOverflow(page)

    await card.getByRole('button', { name: words.yes }).click()
    await expect(card.getByRole('link', { name: words.add })).toHaveAttribute(
      'href',
      `https://t.me/stub_${String(managedId)}_bot?startchannel&admin=post_messages+delete_messages`
    )
    await request.get(`${ADMIN_URL}/?addToChannel=${String(channel)}&from=${String(person)}&token=${token}`)

    // The page goes on by itself, and the channel is in the bot's list
    await expect(card).toContainText(words.connected(`Channel ${String(channel)}`), { timeout: 20_000 })
    await expect(page.getByRole('heading', { name: String(channel) })).toBeVisible()
    await noOverflow(page)
    expect(await page.content()).not.toContain(token)

    await card.getByRole('button', { name: words.another }).click()
    await expect(card.getByText(words.question)).toBeVisible()
    await expect(page.getByRole('heading', { name: String(channel) })).toHaveCount(0)
  })
}
