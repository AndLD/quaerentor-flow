import { expect, type Page, test } from '@playwright/test'
import { newBotOf } from '../src/lib/bots/new-bot'
import { type Language, signedInAccount } from './support/account'
import { noOverflow } from './support/bots'
import { ADMIN_URL } from './support/ports'

/** The service's own bot of the stubs (apps/api/test/e2e/support/backend.mjs). */
const SERVICE_TOKEN = '555:service-bot-of-the-specs'

const WORDS = {
  uk: {
    card: 'Протестуйте бота безкоштовно',
    elsewhere: 'Ні, я живу деінде',
    run: 'Запустити безкоштовний тест',
    post: 'Тестовий допис',
    notSent: 'У канал не надіслано: тестовий запуск',
    join: 'Приєднати в налаштуваннях',
    chat: 'Чат у Telegram',
    joinChat: 'Приєднати мій Telegram',
    open: 'Відкрити Telegram',
    joined: 'Приєднано: ',
    send: 'Надіслати мені в Telegram',
    sent: 'Надіслано у ваш Telegram.',
    last: 'Переглянути останній тестовий допис',
    left: 'Безкоштовних тестів залишилось: 4',
    refused: 'Безкоштовна перевірка не працює з цими темами',
    why: 'Продаж наркотиків чи зброї не обслуговується.',
    report: 'Це помилка: повідомити',
    reported: 'Ви повідомили про цю відмову.',
    title: 'Нова електростанція запрацювала'
  },
  en: {
    card: 'Test your bot for free',
    elsewhere: 'No, I live elsewhere',
    run: 'Run a free test',
    post: 'Test post',
    notSent: 'Not sent to any channel: a test run',
    join: 'Join in the settings',
    chat: 'Telegram chat',
    joinChat: 'Join my Telegram',
    open: 'Open Telegram',
    joined: 'Joined: ',
    send: 'Send it to my Telegram',
    sent: 'Sent to your Telegram.',
    last: 'See your last test post',
    left: 'Free tests left: 4',
    refused: 'The free test does not serve these topics',
    why: 'The sale of drugs or weapons is not served.',
    report: 'This is a mistake: report it',
    reported: 'You reported this refusal.',
    title: 'A new power station has started working'
  }
} as const

const sentTexts = async (page: Page): Promise<string[]> =>
  (await (await page.request.get(`${ADMIN_URL}/?sentBy=${SERVICE_TOKEN}`)).json()) as string[]

/** A bot with no channel and no key, searching Tavily, that the specs' runner takes. */
async function makeTestBot(page: Page, language: Language, topic = 'Energy'): Promise<string> {
  const { name, configuration } = newBotOf({ name: `${topic} news`, topic }, language)
  const tavily = { id: 'tavily', kind: 'tavily', enabled: true, maxCandidates: 30, searchesPerRun: 1, domains: [] }
  const response = await page.request.post('/api/bots', {
    data: { name, configuration: { ...configuration, sources: { ...configuration.sources, sources: [tavily] } } }
  })
  if (!response.ok()) throw new Error(`The making of a test bot failed: ${String(response.status())}`)
  const { id } = (await response.json()) as { id: string }
  const moved = await page.request.post(`${ADMIN_URL}/?runBot=${id}`)
  if (!moved.ok()) throw new Error(`The move of a test bot failed: ${String(moved.status())}`)
  return id
}

// The browser's time zone decides with the account's whether a test run is made
test.use({ timezoneId: 'Europe/Kyiv' })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = WORDS[language]

  test(`tests a bot with no key or channel, and sends the post to the private chat (${language})`, async ({
    page,
    request
  }) => {
    test.slow()
    await signedInAccount(page, language)
    const id = await makeTestBot(page, language)
    await page.goto(`/${language}/app/bots/${id}`)

    const card = page.getByRole('region', { name: text.card })
    await card.getByRole('button', { name: text.elsewhere }).click()
    await card.getByRole('button', { name: text.run }).click()
    await page.waitForURL(/\/runs\//)
    const run = page.url()

    const post = page.getByRole('region', { name: text.post })
    await expect(post).toContainText(text.title, { timeout: 30_000 })
    await expect(post.getByText(text.notSent, { exact: true })).toBeVisible()
    await noOverflow(page)

    // The page was closed: the bot's page leads to the post, and counts the run
    await page.goto(`/${language}/app/bots/${id}`)
    await expect(card).toContainText(text.left)
    await card.getByRole('link', { name: text.last }).click()
    await expect(post).toContainText(text.title)

    // A chat joined afterwards gets the post that is ready, with no new run
    await page.getByRole('link', { name: text.join }).click()
    const chat = Math.floor(Math.random() * 1_000_000_000) + 1
    const telegram = page.getByRole('region', { name: text.chat })
    await telegram.getByRole('button', { name: text.joinChat }).click()
    const link = await telegram.getByRole('link', { name: text.open }).getAttribute('href')
    const code = new URL(link ?? '').searchParams.get('start') ?? ''
    await request.get(`${ADMIN_URL}/?startChat=${String(chat)}&username=person_${String(chat)}&code=${code}`)
    await expect(telegram).toContainText(text.joined, { timeout: 15_000 })
    await page.goto(run)
    await page.getByRole('button', { name: text.send }).click()
    await expect(page.getByText(text.sent, { exact: true })).toBeVisible({ timeout: 30_000 })
    await expect.poll(async () => (await sentTexts(page)).some((body) => body.includes(text.title))).toBe(true)

    // A second test finds the same items again, and sends its post by itself
    await page.goto(`/${language}/app/bots/${id}`)
    await card.getByRole('button', { name: text.run }).click()
    await page.waitForURL(/\/runs\//)
    await expect(post).toContainText(text.title, { timeout: 30_000 })
    await expect(page.getByText(text.sent, { exact: true })).toBeVisible({ timeout: 30_000 })
    await noOverflow(page)
  })

  test(`refuses a test of a topic that is not served, says why, and takes a report (${language})`, async ({ page }) => {
    test.slow()
    await signedInAccount(page, language)
    const id = await makeTestBot(page, language, 'Weapons for sale')
    await page.goto(`/${language}/app/bots/${id}`)

    const card = page.getByRole('region', { name: text.card })
    await card.getByRole('button', { name: text.elsewhere }).click()
    await card.getByRole('button', { name: text.run }).click()
    await page.waitForURL(/\/runs\//)

    // The run stops before any search, and its page says which topic and why
    const refusal = page.getByRole('group', { name: text.refused })
    await expect(refusal).toContainText(text.why, { timeout: 30_000 })
    await noOverflow(page)
    await refusal.getByRole('button', { name: text.report }).click()
    await expect(refusal).toContainText(text.reported)

    // The bot's page shows the refusal in place of the run
    await page.goto(`/${language}/app/bots/${id}`)
    await expect(card.getByRole('group', { name: text.refused })).toContainText('Weapons for sale')
    await expect(card.getByRole('button', { name: text.run })).toHaveCount(0)
    await noOverflow(page)
  })
}
