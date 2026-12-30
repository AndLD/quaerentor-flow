import { expect, type Page, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'

// The option "Leave out media from Russia" (I-94): offered in the making of a bot in Russian whose user is from Ukraine, and found by everybody
// on the page of sources, where the blocked sites take a whole ending too.

const WORDS = {
  sentence: 'За чим ви хочете стежити?',
  ask: 'Запропонувати бота',
  proposal: 'Ваш бот, як його запропоновано',
  option: 'Не показувати медіа з Росії',
  card: 'Медіа з Росії',
  blocked: 'Заблоковані сайти',
  blockedOptional: 'Заблоковані сайти (необов’язково)',
  make: 'Створити бота',
  save: 'Зберегти',
  saved: 'Збережено. Діє з наступного запуску.',
  language: 'Мова дописів',
  hint: 'Відкрити сторінку джерел'
} as const

interface SavedBot {
  version: number
  configuration: { language: string; sources: { leaveOutRussia: boolean; blocked: string[] } }
}

const botOf = async (page: Page, id: string): Promise<SavedBot> =>
  (await (await page.request.get(`/api/bots/${id}`)).json()) as SavedBot

/** The proposal of a bot from a sentence in Russian, on the user's own key of the model, so that no test run spends the service's. */
async function proposeInRussian(page: Page): Promise<ReturnType<Page['getByRole']>> {
  expect((await page.request.put('/api/account/keys/gemini', { data: { key: 'stub-key-of-the-model' } })).ok()).toBe(
    true
  )
  await page.goto('/uk/app/bots')
  const card = page.getByRole('region', { name: 'Напишіть, за чим хочете стежити' })
  await card.getByLabel(WORDS.sentence).fill('Новости о новых электростанциях')
  await card.getByRole('button', { name: WORDS.ask }).click()
  await expect(card.getByText(WORDS.proposal)).toBeVisible({ timeout: 30_000 })
  await expect(card.getByLabel(WORDS.language)).toHaveValue('ru')
  return card
}

test.describe('the option to leave out media from Russia, for a user from Ukraine', () => {
  test.use({ timezoneId: 'Europe/Kyiv' })

  test('is offered with its reason in the making of a bot in Russian, off at first, and is kept by the bot', async ({
    page
  }) => {
    test.slow()
    await signedInAccount(page, 'uk')
    const card = await proposeInRussian(page)

    const option = card.getByLabel(WORDS.option)
    await expect(option).not.toBeChecked()
    await expect(option).toHaveAccessibleDescription(/Через війну Україна блокує доступ до багатьох із них/)
    // The blocked sites are there, closed at first
    await expect(card.getByLabel(WORDS.blocked)).toBeHidden()
    await card.getByText(WORDS.blockedOptional).click()
    await card.getByLabel(WORDS.blocked).fill('spam.example\n.su')
    await option.check()
    await noOverflow(page)

    await card.getByLabel('Назва', { exact: true }).fill('Моя энергия')
    await card.getByRole('button', { name: WORDS.make }).click()
    await page.waitForURL(/\/app\/bots\/[0-9a-f-]{36}$/)

    const { bots } = (await (await page.request.get('/api/bots')).json()) as { bots: { id: string }[] }
    const bot = await botOf(page, bots[0]?.id ?? '')
    expect(bot.configuration.sources.leaveOutRussia).toBe(true)
    expect(bot.configuration.sources.blocked).toEqual(['spam.example', '.su'])
  })

  test('is hinted at on the form of the posts when the bot turns to Russian, and the hint leads to the page of sources', async ({
    page
  }) => {
    await signedInAccount(page, 'uk')
    const id = await makeBot(page, 'uk')
    await page.goto(`/uk/app/bots/${id}/post`)
    await expect(page.getByRole('link', { name: WORDS.hint })).toBeHidden()

    await page.getByLabel(WORDS.language).selectOption('ru')
    await page.getByRole('link', { name: WORDS.hint }).click()

    await expect(page).toHaveURL(new RegExp(`/uk/app/bots/${id}/sources`))
    await expect(page.getByRole('region', { name: WORDS.card })).toBeVisible()
    await noOverflow(page)
  })
})

test.describe('the option to leave out media from Russia, for a user from elsewhere', () => {
  test.use({ timezoneId: 'Europe/Berlin' })

  test('is not offered in the making of a bot in Russian, and nothing hints at it', async ({ page }) => {
    test.slow()
    await signedInAccount(page, 'uk')
    expect((await page.request.patch('/api/account', { data: { timeZone: 'Europe/Berlin' } })).ok()).toBe(true)
    const card = await proposeInRussian(page)

    await expect(card.getByLabel(WORDS.option)).toHaveCount(0)
    // The sites that a user blocks by hand are theirs to keep out, whatever their place
    await expect(card.getByText(WORDS.blockedOptional)).toBeVisible()
  })
})

test.describe('the page of sources', () => {
  test('holds the option for every bot, whatever its language, and a whole ending blocked by hand', async ({
    page
  }) => {
    await signedInAccount(page, 'uk')
    const id = await makeBot(page, 'uk')
    expect((await botOf(page, id)).configuration.sources.leaveOutRussia).toBe(false)

    await page.goto(`/uk/app/bots/${id}/sources`)
    const card = page.getByRole('region', { name: WORDS.card })
    await expect(card.getByLabel(WORDS.option)).not.toBeChecked()
    await card.getByLabel(WORDS.option).check()
    await card.getByRole('button', { name: WORDS.save, exact: true }).click()
    await expect(card.getByRole('status')).toHaveText(WORDS.saved)
    await noOverflow(page)
    expect((await botOf(page, id)).configuration.sources.leaveOutRussia).toBe(true)

    // The sites of the criteria take an ending, and the option stays as it was
    await page.goto(`/uk/app/bots/${id}/search`)
    await page.getByLabel(WORDS.blocked).fill('.ru')
    await page.getByRole('button', { name: WORDS.save, exact: true }).click()
    await expect(page.getByRole('status')).toHaveText(WORDS.saved)
    const saved = (await botOf(page, id)).configuration.sources
    expect(saved.blocked).toEqual(['.ru'])
    expect(saved.leaveOutRussia).toBe(true)

    // It is turned off again, and everything is back
    await page.goto(`/uk/app/bots/${id}/sources`)
    // The page holds a card of its own for each setting that saves on its own (the checkbox of new sources, 28.8), each with its button
    const again = page.getByRole('region', { name: WORDS.card })
    await again.getByLabel(WORDS.option).uncheck()
    await again.getByRole('button', { name: WORDS.save, exact: true }).click()
    await expect(again.getByRole('status')).toHaveText(WORDS.saved)
    expect((await botOf(page, id)).configuration.sources.leaveOutRussia).toBe(false)
  })
})
