import { expect, type Page, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { noOverflow } from './support/bots'
import { ADMIN_URL } from './support/ports'

const WORDS = {
  uk: {
    card: 'Напишіть, за чим хочете стежити',
    elsewhere: 'Ні, я живу деінде',
    sentence: 'За чим ви хочете стежити?',
    ask: 'Запропонувати бота',
    proposal: 'Ваш бот, як його запропоновано',
    name: 'Назва',
    run: 'Запустити безкоштовний тест',
    post: 'Тестовий допис',
    greeting: 'Привіт, як справи?',
    language: 'Якою мовою мають бути дописи?',
    ukrainian: 'Українська',
    request: 'Новини про нові електростанції',
    kept: 'Знахідки, що пройшли відбір',
    widerOnly: 'знайдено лише ширшим пошуком'
  },
  en: {
    card: 'Say what you want to follow',
    elsewhere: 'No, I live elsewhere',
    sentence: 'What do you want to follow?',
    ask: 'Propose a bot',
    proposal: 'Your bot, as proposed',
    name: 'Name',
    run: 'Run a free test',
    post: 'Test post',
    greeting: 'Hello, how are you?',
    language: 'In which language should the posts be?',
    ukrainian: 'Ukrainian',
    request: 'News about new power stations',
    kept: 'Items that passed',
    widerOnly: 'found by the wider search only'
  }
} as const

/** Moves the bot into the group of the specs' runner and gives it the source that the runner's stub answers. */
async function readyForTheRunner(page: Page, id: string): Promise<void> {
  const { version, configuration } = (await (await page.request.get(`/api/bots/${id}`)).json()) as {
    version: number
    configuration: { sources: { sources: { kind: string; enabled: boolean }[] } }
  }
  // A bot made from a sentence is given its search services by the server, as one made by hand is (28.7)
  expect(configuration.sources.sources.map(({ kind, enabled }) => [kind, enabled])).toEqual([
    ['google-news-rss', true],
    ['bing-news-rss', false]
  ])
  // The bot's own source is off, so that what the run finds is what the wider search alone found
  const tavily = { id: 'tavily', kind: 'tavily', enabled: false, maxCandidates: 30, searchesPerRun: 1, domains: [] }
  const saved = await page.request.put(`/api/bots/${id}`, {
    data: { version, configuration: { ...configuration, sources: { ...configuration.sources, sources: [tavily] } } }
  })
  if (!saved.ok()) throw new Error(`The change of a test bot failed: ${String(saved.status())}`)
  const moved = await page.request.post(`${ADMIN_URL}/?runBot=${id}`)
  if (!moved.ok()) throw new Error(`The move of a test bot failed: ${String(moved.status())}`)
}

// The browser's time zone decides with the account's whether the service's key is spent
test.use({ timezoneId: 'Europe/Kyiv' })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = WORDS[language]

  test(`sets up a bot from one sentence, and runs a test of it by one press (${language})`, async ({ page }) => {
    test.slow()
    await signedInAccount(page, language)
    await page.goto(`/${language}/app/welcome`)
    const card = page.getByRole('region', { name: text.card })
    await card.getByRole('button', { name: text.elsewhere }).click()

    // What names nothing to follow gets a question back, with an example to start from
    await card.getByLabel(text.sentence).fill(text.greeting)
    await card.getByRole('button', { name: text.ask }).click()
    await expect(card.getByText('What should the bot follow?')).toBeVisible({ timeout: 30_000 })

    // A sentence in a language that no bot writes in asks for the language of the posts
    await card.getByLabel(text.sentence).fill('Chci zprávy o elektrárnách')
    await card.getByRole('button', { name: text.ask }).click()
    await expect(card.getByText(text.language)).toBeVisible({ timeout: 30_000 })
    await card.getByRole('button', { name: text.ukrainian }).click()
    await expect(card.getByText(text.proposal)).toBeVisible({ timeout: 30_000 })

    await card.getByLabel(text.sentence).fill(text.request)
    await card.getByRole('button', { name: text.ask }).click()
    await expect(card.getByText(text.proposal)).toBeVisible({ timeout: 30_000 })
    await noOverflow(page)

    // Before the run starts, the specs move the bot into their runner's group, and have it search the stub of Tavily
    await page.route('**/api/bots/*/runs/test', async (route) => {
      await readyForTheRunner(page, route.request().url().split('/').at(-3) ?? '')
      await route.continue()
    })
    await card.getByLabel(text.name, { exact: true }).fill('My energy')
    await card.getByRole('button', { name: text.run }).click()
    await page.waitForURL(/\/runs\//)

    await expect(page.getByRole('region', { name: text.post })).toContainText(/\S/, { timeout: 30_000 })
    // What passed is folded under its heading
    await page.getByRole('button', { name: text.kept }).click()
    await expect(page.getByText(text.widerOnly).first()).toBeVisible()
    await noOverflow(page)
  })
}
