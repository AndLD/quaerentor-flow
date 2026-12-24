import { expect, type Page, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makePublishingBot, noOverflow, sentBy } from './support/bots'
import { ADMIN_URL } from './support/ports'

// A bot that writes its posts in Russian (I-92), from the sentence to the test post and from the form of the posts to the post sent.

const WORDS = {
  elsewhere: 'Ні, я живу деінде',
  sentence: 'За чим ви хочете стежити?',
  ask: 'Запропонувати бота',
  proposal: 'Ваш бот, як його запропоновано',
  language: 'Мова дописів',
  name: 'Назва',
  run: 'Запустити безкоштовний тест',
  post: 'Тестовий допис',
  design: 'Дизайн дописів',
  preview: 'Попередній перегляд',
  notes: 'Примітки щодо мови',
  runNow: 'Запустити зараз',
  save: 'Зберегти',
  saved: 'Збережено. Діє з наступного запуску.'
} as const

const RUSSIAN_SAMPLE = 'Пример ещё одной находки этой темы'
const RUSSIAN_TITLE = 'Новая электростанция заработала'

/** Moves the bot into the group of the specs' runner and gives it the source that the runner's stub answers. */
async function readyForTheRunner(page: Page, id: string): Promise<void> {
  const { version, configuration } = (await (await page.request.get(`/api/bots/${id}`)).json()) as {
    version: number
    configuration: { sources: object }
  }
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

test.describe('a bot in Russian', () => {
  test('is proposed from a sentence in Russian, and its test post is in Russian', async ({ page }) => {
    test.slow()
    await signedInAccount(page, 'uk')
    await page.goto('/uk/app/welcome')
    const card = page.getByRole('region', { name: 'Напишіть, за чим хочете стежити' })
    await card.getByRole('button', { name: WORDS.elsewhere }).click()

    // The letters of the sentence decide: no question of the language of the posts is asked
    await card.getByLabel(WORDS.sentence).fill('Новости о новых электростанциях')
    await card.getByRole('button', { name: WORDS.ask }).click()
    await expect(card.getByText(WORDS.proposal)).toBeVisible({ timeout: 30_000 })
    await expect(card.getByLabel(WORDS.language)).toHaveValue('ru')
    await noOverflow(page)

    await page.route('**/api/bots/*/runs/test', async (route) => {
      await readyForTheRunner(page, route.request().url().split('/').at(-3) ?? '')
      await route.continue()
    })
    await card.getByLabel(WORDS.name, { exact: true }).fill('Моя энергия')
    await card.getByRole('button', { name: WORDS.run }).click()
    await page.waitForURL(/\/runs\//)

    await expect(page.getByRole('region', { name: WORDS.post })).toContainText(RUSSIAN_TITLE, { timeout: 30_000 })
    await noOverflow(page)
  })

  test('shows its design in Russian, and sends the post in Russian by its template', async ({ page }) => {
    await signedInAccount(page, 'uk')
    // An account in Russian makes its first bot in Russian
    const patched = await page.request.patch('/api/account', { data: { language: 'ru' } })
    expect(patched.ok()).toBe(true)
    const { id, token } = await makePublishingBot(page, 'ru')
    const bot = (await (await page.request.get(`/api/bots/${id}`)).json()) as { configuration: { language: string } }
    expect(bot.configuration.language).toBe('ru')

    await page.goto(`/uk/app/bots/${id}/post`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(WORDS.design)
    await expect(page.getByLabel(WORDS.language)).toHaveValue('ru')
    // The notes are of the language check, which a bot in Russian has as one in Ukrainian does
    await expect(page.getByLabel(WORDS.notes)).toBeVisible()
    await expect(page.getByRole('region', { name: WORDS.preview }).getByText(RUSSIAN_SAMPLE)).toBeVisible()
    await noOverflow(page)

    await page.goto(`/uk/app/bots/${id}`)
    await page.getByRole('button', { name: WORDS.runNow }).click()
    await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)
    const [post = ''] = await sentBy(page, token)
    expect(post).toContain(RUSSIAN_TITLE)
    expect(post).not.toContain('Нова електростанція')
    // The date of the post is written in Russian: the month in the genitive
    expect(post).toMatch(
      /News of \d{1,2} (января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)/
    )
  })

  test('changes the language of a bot that exists by its settings, and its next post is in the new one', async ({
    page
  }) => {
    await signedInAccount(page, 'uk')
    const { id, token } = await makePublishingBot(page, 'uk')
    await page.goto(`/uk/app/bots/${id}/post`)
    const language = page.getByLabel(WORDS.language)
    await expect(language).toHaveValue('uk')
    await language.selectOption('ru')
    await expect(page.getByRole('region', { name: WORDS.preview }).getByText(RUSSIAN_SAMPLE)).toBeVisible()
    await page.getByRole('button', { name: WORDS.save, exact: true }).click()
    await expect(page.getByRole('status')).toHaveText(WORDS.saved)

    await page.goto(`/uk/app/bots/${id}`)
    await page.getByRole('button', { name: WORDS.runNow }).click()
    await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)
    expect((await sentBy(page, token))[0]).toContain(RUSSIAN_TITLE)
  })
})
