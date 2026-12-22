import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'
import { ADMIN_URL } from './support/ports'

const WORDS = {
  uk: {
    title: 'Підготуйте його до справжньої роботи',
    digest: 'Надсилати мені',
    newKey: 'Ключ Google Gemini',
    saveKey: 'Перевірити й зберегти ключ Google Gemini',
    refused: /ключ не прийнято/,
    kept: /Ключ збережено, закінчується на …gggg/,
    verify: 'підтвердити акаунт',
    next: 'Далі',
    card: 'Дайджест у ваш приватний чат',
    join: 'Приєднати чат у Telegram',
    open: 'Відкрити Telegram',
    joined: 'Приєднано як @',
    switchOn: 'Увімкнути дайджест',
    on: 'Бот увімкнений',
    finish: 'Завершити й відкрити бота',
    left: 'Кроки до справжньої роботи, що лишилися',
    done: 'зроблено'
  },
  en: {
    title: 'Prepare it for real work',
    digest: 'Send them to me',
    newKey: 'Google Gemini key',
    saveKey: 'Check and save the Google Gemini key',
    refused: /key was refused/,
    kept: /Key set, ending …gggg/,
    verify: 'verify the account',
    next: 'Continue',
    card: 'Digest to your private chat',
    join: 'Join the chat in Telegram',
    open: 'Open Telegram',
    joined: 'Joined as @',
    switchOn: 'Switch the digest on',
    on: 'The bot is on',
    finish: 'Finish and open the bot',
    left: 'Steps to real work left',
    done: 'done'
  }
} as const

/** A key of the stubs, which knows every key that does not start with `unknown`. */
const KEY = `AIza-${'g'.repeat(32)}`

// 375 px is the narrowest screen of the setup
test.use({ viewport: { width: 375, height: 800 } })

for (const language of ['uk', 'en'] as const) {
  const text = WORDS[language]

  test(`the second guide takes the way to the private chat, with a key refused and corrected (${language})`, async ({
    page,
    request
  }) => {
    test.slow()
    await signedInAccount(page, language)
    const id = await makeBot(page, language)
    await page.goto(`/${language}/app/welcome?step=where&bot=${id}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
    await noOverflow(page)
    await page.getByRole('link', { name: text.digest }).click()

    // The key is refused with its reason, the help for a key that cannot be had is there, and a good key is checked
    await expect(page.getByRole('link', { name: text.verify })).toBeVisible()
    await page.getByLabel(text.newKey, { exact: true }).fill(`unknown-${'u'.repeat(20)}`)
    await page.getByRole('button', { name: text.saveKey }).click()
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(text.refused)
    await page.getByLabel(text.newKey, { exact: true }).fill(KEY)
    await page.getByRole('button', { name: text.saveKey }).click()
    await expect(page.getByText(text.kept)).toBeVisible()
    await noOverflow(page)
    await page.reload()
    await expect(page.getByRole('listitem').filter({ hasText: text.done }).first()).toBeVisible()
    await page.getByRole('link', { name: text.next, exact: true }).click()

    // The private chat is joined by one press of Start, and the digest is switched on
    const card = page.getByRole('region', { name: text.card })
    await card.getByRole('button', { name: text.join }).click()
    const chat = Math.floor(Math.random() * 1_000_000_000) + 1
    const username = `person_${String(chat)}`
    const link = await card.getByRole('link', { name: text.open }).getAttribute('href')
    const code = new URL(link ?? '').searchParams.get('start') ?? ''
    await request.get(`${ADMIN_URL}/?startChat=${String(chat)}&username=${username}&code=${code}`)
    await expect(card).toContainText(`${text.joined}${username}`, { timeout: 15_000 })
    await card.getByRole('button', { name: text.switchOn }).click()
    await expect(page).toHaveURL(new RegExp('step=digest'))
    await noOverflow(page)
    await page.reload()
    await page.getByRole('link', { name: text.next, exact: true }).click()

    // The bot is on, with the time of its first run, and the guide ends at its page, which has no steps left
    await expect(page.getByRole('region', { name: text.on })).toContainText(/\d/)
    await noOverflow(page)
    await page.getByRole('button', { name: text.finish }).click()
    await expect(page).toHaveURL(`/${language}/app/bots/${id}`)
    await expect(page.getByRole('region', { name: text.left })).toHaveCount(0)
  })
}
