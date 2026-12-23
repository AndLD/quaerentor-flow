import { expect, test } from '@playwright/test'
import { type Language, PASSWORD, STUB_CODE, uniqueEmail } from './support/account'
import { noOverflow } from './support/bots'
import { TEXTS } from './support/texts'

// The sample posts of the landing page (task 21.11): a post of a run for each example, in both languages, and the example kept over the
// sign-up and the confirmation for the first setup. The main button's states are in landing-switches.spec.ts.
const WORDS = {
  uk: {
    headers: {
      news: 'Новини технологій: 22 грудня',
      prices: 'Ціни на комп’ютерне залізо: 22 грудня',
      tickets: 'Квитки на концерти: 22 грудня'
    },
    date: '22 грудня 2026',
    make: 'Зробити такого самого',
    elsewhere: 'Ні, я живу деінде',
    sentence: 'За чим ви хочете стежити?',
    idea: 'Квитки на концерти: нові тури, попередній продаж і дати, коли квитки з’являються'
  },
  en: {
    headers: {
      news: 'Technology news: 22 December',
      prices: 'Computer hardware prices: 22 December',
      tickets: 'Concert tickets: 22 December'
    },
    date: '22 December 2026',
    make: 'Make one like this',
    elsewhere: 'No, I live elsewhere',
    sentence: 'What do you want to follow?',
    idea: 'Concert tickets: new tours, presales and dates when tickets go on sale'
  }
} as const satisfies Record<Language, object>

// The browser's time zone decides with the account's whether the service's key is spent
test.use({ timezoneId: 'Europe/Kyiv' })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const words = WORDS[language]
  const text = TEXTS[language]

  test.describe(`the sample posts of the landing page in ${language}`, () => {
    test('show a post with its date and its sources linked under each example', async ({ page }) => {
      await page.goto(`/${language}`)

      for (const [subject, header] of Object.entries(words.headers)) {
        const post = page.getByTestId(`example-post-${subject}`)
        await expect(post).toContainText(header)
        await expect(post).toContainText(words.date)
        await expect(post.locator('a[href^="https://"]').first()).toBeVisible()
        await post.scrollIntoViewIfNeeded()
      }
      await noOverflow(page)
    })

    test('keep the example over the sign-up for the first setup', async ({ page }) => {
      await page.goto(`/${language}`)
      await page.getByTestId('example-post-tickets').getByRole('link', { name: words.make }).click()
      await expect(page).toHaveURL(`/${language}/sign-up`)

      const email = uniqueEmail('example')
      await page.getByLabel(text.email, { exact: true }).fill(email)
      await page.getByLabel(text.password, { exact: true }).fill(PASSWORD)
      await page.getByRole('checkbox', { name: text.terms }).check()
      await page.getByRole('button', { name: text.signUp }).click()
      await expect(page).toHaveURL(`/${language}/confirm-email`)
      await page.getByLabel(text.code, { exact: true }).fill(STUB_CODE)
      await page.getByRole('button', { name: text.confirm, exact: true }).click()
      await expect(page).toHaveURL(`/${language}/sign-in?notice=confirmed`)
      await page.getByLabel(text.password, { exact: true }).fill(PASSWORD)
      await page.getByRole('button', { name: text.signIn }).click()

      await expect(page).toHaveURL(`/${language}/app/welcome`)
      await page.getByRole('button', { name: words.elsewhere }).click()
      await expect(page.getByLabel(words.sentence)).toHaveValue(words.idea)
      await noOverflow(page)
    })
  })
}
