import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { makeBot } from './support/bots'
import { TEXTS } from './support/texts'

// The colour contrast of the pages (I-148, I-165): white text on the primary colour, and the primary as a mark, reach WCAG AA in both themes and
// both languages, on the landing page, a bot’s page, the security page, which shows the current session in green, and the admin area’s overview. Axe reads the rendered colours, so a button under a hover
// or a card over a gradient is counted as the visitor sees it.
const THEMES = ['light', 'dark'] as const
const LANGUAGES: readonly Language[] = ['uk', 'en']

const contrastIssues = async (page: Page): Promise<string[]> => {
  const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()
  return violations.flatMap(({ nodes }) =>
    nodes.map(({ target, any }) => `${target.join(' ')}: ${any.map((c) => c.message).join(' ')}`)
  )
}

for (const scheme of THEMES) {
  for (const language of LANGUAGES) {
    test.describe(`the ${scheme} theme in ${language}`, () => {
      test.use({ colorScheme: scheme })

      test('has no text that is hard to read on the landing page', async ({ page }) => {
        await page.goto(`/${language}`)
        await expect(page.getByRole('main')).toBeVisible()

        expect(await contrastIssues(page)).toEqual([])
      })

      test('has no text that is hard to read on a bot’s page', async ({ page }) => {
        await signedInAccount(page, language)
        const id = await makeBot(page, language)
        await page.goto(`/${language}/app/bots/${id}`)
        await expect(page.getByRole('main')).toBeVisible()

        expect(await contrastIssues(page)).toEqual([])
      })

      test('has no green text that is hard to read on the security page', async ({ page }) => {
        await signedInAccount(page, language)
        await page.goto(`/${language}/app/settings/security`)
        await expect(page.getByText(TEXTS[language].security.thisDevice)).toBeVisible()

        expect(await contrastIssues(page)).toEqual([])
      })

      test('has no text that is hard to read in the admin area', async ({ page }) => {
        await adminOf(page, language, ['dashboard.view'])
        await page.goto(`/${language}/admin`)
        await expect(page.getByRole('main')).toBeVisible()

        expect(await contrastIssues(page)).toEqual([])
      })
    })
  }
}
