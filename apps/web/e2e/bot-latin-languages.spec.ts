import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makePublishingBot, noOverflow, readyForTheRunner, sentBy } from './support/bots'

// A bot that writes its posts in French, German or Polish (task 26.6), from the sentence to the test post, and from a bot that exists to the post sent. The languages are
// in preview, so this runs only where the build and the API offer the six (`NEXT_PUBLIC_PREVIEW_LANGUAGES=true` and `PREVIEW_LANGUAGES=true` in the environment of the run),
// as the second part of `languages-offered.spec.ts` does; task 26.7 offers them to everyone and puts it in the ordinary run.
const PREVIEW = process.env['NEXT_PUBLIC_PREVIEW_LANGUAGES'] === 'true'

const WORDS = {
  elsewhere: 'Ні, я живу деінде',
  sentence: 'За чим ви хочете стежити?',
  ask: 'Запропонувати бота',
  proposal: 'Ваш бот, як його запропоновано',
  language: 'Мова дописів',
  name: 'Назва',
  run: 'Запустити безкоштовний тест',
  post: 'Тестовий допис',
  runNow: 'Запустити зараз'
} as const

/** What each language has: a sentence that its words alone place, the title that the check of the stub writes, and the months of its dates. */
const LANGUAGES = [
  {
    language: 'fr',
    sentence: 'Actualités sur les nouvelles centrales électriques dans le pays',
    title: 'Une nouvelle centrale électrique a démarré',
    date: /News of \d{1,2} (janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)/
  },
  {
    language: 'de',
    sentence: 'Die Nachrichten über die neuen Kraftwerke sind nicht gut',
    title: 'Ein neues Kraftwerk hat den Betrieb aufgenommen',
    date: /News of \d{1,2}\. (Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)/
  },
  {
    language: 'pl',
    sentence: 'Wiadomości o nowych elektrowniach, które są w Polsce',
    title: 'Nowa elektrownia zaczęła działać',
    date: /News of \d{1,2} (stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|października|listopada|grudnia)/
  }
] as const

// The browser's time zone decides with the account's whether the service's key is spent
test.use({ timezoneId: 'Europe/Kyiv' })
test.skip(
  !PREVIEW,
  'this build is the build of production: set NEXT_PUBLIC_PREVIEW_LANGUAGES=true and PREVIEW_LANGUAGES=true to run it'
)

for (const { language, sentence, title, date } of LANGUAGES) {
  test.describe(`a bot in ${language}`, () => {
    test('is proposed from a sentence in it, and its test post is in it', async ({ page }) => {
      test.slow()
      await signedInAccount(page, 'uk')
      await page.goto('/uk/app/welcome')
      const card = page.getByRole('region', { name: 'Напишіть, за чим хочете стежити' })
      await card.getByRole('button', { name: WORDS.elsewhere }).click()

      // The words of the sentence decide: no question of the language of the posts is asked
      await card.getByLabel(WORDS.sentence).fill(sentence)
      await card.getByRole('button', { name: WORDS.ask }).click()
      await expect(card.getByText(WORDS.proposal)).toBeVisible({ timeout: 30_000 })
      await expect(card.getByLabel(WORDS.language)).toHaveValue(language)
      await noOverflow(page)

      await page.route('**/api/bots/*/runs/test', async (route) => {
        await readyForTheRunner(page, route.request().url().split('/').at(-3) ?? '')
        await route.continue()
      })
      await card.getByLabel(WORDS.name, { exact: true }).fill('Energy')
      await card.getByRole('button', { name: WORDS.run }).click()
      await page.waitForURL(/\/runs\//)

      await expect(page.getByRole('region', { name: WORDS.post })).toContainText(title, { timeout: 30_000 })
      await noOverflow(page)
    })

    test('writes the post that a bot that exists sends in it, with the date in its words', async ({ page }) => {
      await signedInAccount(page, 'uk')
      const { id, token } = await makePublishingBot(page, 'uk')
      const { version, configuration } = (await (await page.request.get(`/api/bots/${id}`)).json()) as {
        version: number
        configuration: object
      }
      const saved = await page.request.put(`/api/bots/${id}`, {
        data: { version, configuration: { ...configuration, language } }
      })
      expect(saved.ok()).toBe(true)

      await page.goto(`/uk/app/bots/${id}`)
      await page.getByRole('button', { name: WORDS.runNow }).click()
      await expect.poll(() => sentBy(page, token), { timeout: 20_000 }).toHaveLength(1)
      const [post = ''] = await sentBy(page, token)
      expect(post).toContain(title)
      expect(post).not.toContain('Нова електростанція')
      expect(post).toMatch(date)
    })
  })
}
