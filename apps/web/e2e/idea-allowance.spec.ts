import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { noOverflow } from './support/bots'
import { ADMIN_URL } from './support/ports'

// The bots from a sentence that are left (I-237): the line under the field says how many, of how many and when all are back; with none left the
// page says so before anything is typed, the button cannot be pressed, what was typed stays and a bot is made by hand. The model is the specs' stub.

const WORDS = {
  uk: {
    elsewhere: 'Ні, я живу деінде',
    sentence: 'За чим ви хочете стежити?',
    ask: 'Запропонувати бота',
    proposal: 'Ваш бот, як його запропоновано',
    line: /Пропозиції ШІ: залишилося 1 з 10\. Усі 10 повернуться (сьогодні|завтра) о \d\d:\d\d [A-Z]{3}\+\d, через 2[01] год/,
    each: 'Кожен запит враховується',
    none: 'Пропозицій ШІ не залишилося.',
    back: /Усі 10 повернуться (сьогодні|завтра) о \d\d:\d\d [A-Z]{3}\+\d, через 2[01] год/,
    byHand: 'Створити бота вручну',
    name: 'Назва',
    topic: 'Що він має відстежувати?',
    create: 'Створити бота',
    request: 'Новини про нові електростанції'
  },
  en: {
    elsewhere: 'No, I live elsewhere',
    sentence: 'What do you want to follow?',
    ask: 'Propose a bot',
    proposal: 'Your bot, as proposed',
    line: /AI suggestions: 1 of 10 left\. All 10 are back (today|tomorrow) at \d\d:\d\d [A-Z]{3}\+\d, in 2[01] h/,
    each: 'Each request counts',
    none: 'No AI suggestions left.',
    back: /All 10 are back (today|tomorrow) at \d\d:\d\d [A-Z]{3}\+\d, in 2[01] h/,
    byHand: 'Make a bot by hand',
    name: 'Name',
    topic: 'What should it follow?',
    create: 'Create the bot',
    request: 'News about new power stations'
  }
} as const

/** `IDEA_PICTURES=1` keeps a picture of each state under `test-results/idea-pictures`, for the eye: nothing of it is committed. */
async function shoot(page: Page, name: string): Promise<void> {
  if (process.env['IDEA_PICTURES'] === undefined) return
  const folder = join(__dirname, '..', 'test-results', 'idea-pictures')
  mkdirSync(folder, { recursive: true })
  await page.screenshot({
    path: join(folder, `${name}-${String(page.viewportSize()?.width ?? 0)}.png`),
    fullPage: true
  })
}

const admin = async (page: Page, query: string): Promise<void> => {
  expect((await page.request.post(`${ADMIN_URL}/?${query}`)).ok()).toBe(true)
}

// The browser's time zone decides with the account's whether the service's key is spent
test.use({ timezoneId: 'Europe/Kyiv' })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = WORDS[language]

  test(`a user is told the last suggestion is used, keeps what they typed and makes the bot by hand (${language})`, async ({
    page
  }) => {
    test.slow()
    const { email } = await signedInAccount(page, language)
    // Many bots left and nine of the ten suggestions used, three hours ago, in one window
    await admin(page, `raiseBotsOf=${encodeURIComponent(email)}`)
    await admin(page, `seedIdeas=${encodeURIComponent(email)}&count=9&hoursAgo=3`)
    await page.goto(`/${language}/app/welcome`)
    await page.getByRole('button', { name: text.elsewhere }).click()

    // The line: how many are left, of how many, and the one moment when all are back, with the hours to it
    await expect(page.getByText(text.line)).toBeVisible()
    await expect(page.getByText(text.each)).toBeVisible()
    await noOverflow(page)
    await shoot(page, `${language}-line`)

    // The last one is used: the line is right with no reload, the button cannot be pressed and the text stays
    await page.getByLabel(text.sentence).fill(text.request)
    await page.getByRole('button', { name: text.ask }).click()
    await expect(page.getByText(text.proposal)).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(text.none)).toBeVisible()
    await expect(page.getByText(text.back)).toBeVisible()
    await expect(page.getByRole('button', { name: text.ask })).toBeDisabled()
    await expect(page.getByLabel(text.sentence)).toHaveValue(text.request)
    await noOverflow(page)
    await shoot(page, `${language}-none-left`)

    // The page says it before anything is typed, too: a new load of it with nothing in the field
    await page.reload()
    await expect(page.getByText(text.none)).toBeVisible()
    await expect(page.getByLabel(text.sentence)).toHaveValue('')
    await expect(page.getByRole('button', { name: text.ask })).toBeDisabled()
    await noOverflow(page)

    // The way to a bot made by hand is there, and the bot is made
    await page.getByRole('link', { name: text.byHand }).click()
    await page.getByLabel(text.name).fill('Energy news')
    await page.getByLabel(text.topic).fill('Energy')
    await page.getByRole('button', { name: text.create }).click()
    // The bot is made: the setup goes on with it, or its free test run starts
    await expect(page).toHaveURL(new RegExp(`/${language}/app/(welcome\\?.*bot=|bots/)`))
  })
}
