import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { noOverflow } from './support/bots'

// The longest sentence that a bot is set up from, a limit of the plan (I-227): the user's field counts the characters and tells a text over
// their limit; an admin raises the limit of the user, who then sends a longer text. The model is the specs' stub.

const TEXT = {
  uk: {
    elsewhere: 'Ні, я живу деінде',
    sentence: 'За чим ви хочете стежити?',
    ask: 'Запропонувати бота',
    proposal: 'Ваш бот, як його запропоновано',
    count: (used: number, limit: number) => `Символів: ${String(used)} з ${String(limit)}`,
    over: /ніж 500, дозволені вашим тарифом/,
    limit: 'Найдовше речення для бота, символів',
    limitError: 'Введіть ціле число від 3 до 4000 або залиште поле порожнім.',
    save: 'Зберегти ліміти',
    saved: 'Ліміти збережено.',
    searchLabel: 'Пошта, ім’я чи ідентифікатор',
    search: 'Шукати',
    figure: 'Найдовше речення для бота'
  },
  en: {
    elsewhere: 'No, I live elsewhere',
    sentence: 'What do you want to follow?',
    ask: 'Propose a bot',
    proposal: 'Your bot, as proposed',
    count: (used: number, limit: number) => `Characters: ${String(used)} of ${String(limit)}`,
    over: /over the 500 that your plan allows/,
    limit: 'Longest sentence of a bot, characters',
    limitError: 'Enter a whole number from 3 to 4000, or leave it empty.',
    save: 'Save the limits',
    saved: 'The limits are saved.',
    searchLabel: 'Email, name or id',
    search: 'Search',
    figure: 'Longest sentence for a bot'
  }
} as const satisfies Record<Language, object>

/** A text of this many characters that the stub of the model reads as a request for a bot. */
const textOf = (length: number): string => 'News about new power stations. '.repeat(40).slice(0, length)

// The browser's time zone decides with the account's whether the service's key is spent
test.use({ timezoneId: 'Europe/Kyiv' })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test(`a user is told a text over their limit, and sends a longer one once an admin raises it (${language})`, async ({
    browser,
    page
  }) => {
    test.slow()
    await adminOf(page, language, ['users.view', 'users.limits'])
    const user = await (await browser.newContext()).newPage()
    const person = await signedInAccount(user, language)
    await user.goto(`/${language}/app/welcome`)
    await user.getByRole('button', { name: text.elsewhere }).click()
    const field = user.getByLabel(text.sentence)

    // Of the plan's 500: the count is shown, and a text over it is told, kept as typed and not sent
    await field.fill(textOf(500))
    await expect(user.getByText(text.count(500, 500))).toBeVisible()
    await expect(user.getByRole('button', { name: text.ask })).toBeEnabled()
    await field.fill(textOf(520))
    await expect(user.getByText(text.over)).toBeVisible()
    await expect(field).toHaveValue(textOf(520))
    await expect(user.getByRole('button', { name: text.ask })).toBeDisabled()
    await noOverflow(user)
    await user.setViewportSize({ width: 360, height: 800 })
    await expect(user.getByText(text.over)).toBeVisible()
    await noOverflow(user)

    // An admin raises the limit of this user: a number above 4000 is refused, 1500 is kept
    await page.goto(`/${language}/admin/users`)
    await page.getByLabel(text.searchLabel).fill(person.email)
    await page.getByRole('button', { name: text.search }).click()
    await page.getByRole('link', { name: person.email }).click()
    await expect(page.getByRole('heading', { level: 2, name: person.email })).toBeVisible()
    await page.getByLabel(text.limit, { exact: true }).fill('4001')
    await page.getByRole('button', { name: text.save }).click()
    await expect(page.getByText(text.limitError)).toBeVisible()
    await page.getByLabel(text.limit, { exact: true }).fill('1500')
    await page.getByRole('button', { name: text.save }).click()
    await expect(page.getByText(text.saved)).toBeVisible()
    await noOverflow(page)

    // The user's cabinet and field take it from the next load, and the longer text goes through to a proposal
    await user.reload()
    await expect(user.getByLabel(text.sentence)).toBeVisible()
    await user.getByLabel(text.sentence).fill(textOf(1200))
    await expect(user.getByText(text.count(1200, 1500))).toBeVisible()
    await user.getByRole('button', { name: text.ask }).click()
    await expect(user.getByText(text.proposal)).toBeVisible({ timeout: 30_000 })
    await noOverflow(user)
    await user.setViewportSize({ width: 1280, height: 800 })
    await noOverflow(user)
    await user.context().close()
  })
}
