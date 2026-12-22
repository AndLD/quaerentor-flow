import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { ADMIN_URL } from './support/ports'

const WORDS = {
  en: { title: 'Telegram chat', join: 'Join my Telegram', open: 'Open Telegram', joined: 'Joined: ', leave: 'Leave' },
  uk: {
    title: 'Чат у Telegram',
    join: 'Приєднати мій Telegram',
    open: 'Відкрити Telegram',
    joined: 'Приєднано: ',
    leave: 'Відʼєднати'
  }
} as const

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  test(`joins a Telegram chat by one press of Start, and leaves it (${language})`, async ({ page, request }) => {
    const words = WORDS[language]
    // A chat of this test alone: a chat belongs to one account
    const chat = Math.floor(Math.random() * 1_000_000_000) + 1
    const username = `person_${String(chat)}`
    await signedInAccount(page, language)
    await page.goto(`/${language}/app/settings`)
    const card = page.getByRole('region', { name: words.title })

    await card.getByRole('button', { name: words.join }).click()
    const link = await card.getByRole('link', { name: words.open }).getAttribute('href')
    const code = new URL(link ?? '').searchParams.get('start') ?? ''
    expect(link).toContain('https://t.me/flow_e2e_bot?start=')
    await request.get(`${ADMIN_URL}/?startChat=${String(chat)}&username=${username}&code=${code}`)

    // The page goes on by itself
    await expect(card).toContainText(`${words.joined}@${username}`, { timeout: 15_000 })
    await card.getByRole('button', { name: words.leave }).click()
    await expect(card).not.toContainText(words.joined)
    await expect(card.getByRole('button', { name: words.join })).toBeVisible()
  })
}
