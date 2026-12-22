import { expect, type Page, test } from '@playwright/test'
import { type Language } from './support/account'
import { adminOf } from './support/admin'
import { failedRun, makePublishingBot } from './support/bots'

// A link inside a list or a table is underlined at rest, in the light and the dark theme (I-137): the pages are walked and every such link is read.

const IN_LIST = 'li a, td a, th a, dd a'
// What stays as it is: buttons made of links, the navigation, the menu and a row of steps
const EXEMPT = "[data-slot='button'], [data-bare-link], nav, [role='menu']"

async function expectUnderlined(page: Page, path: string, minimum: number): Promise<void> {
  const read = (): Promise<{ text: string | null; line: string }[]> =>
    page
      .locator(IN_LIST)
      .evaluateAll(
        (links, exempt) =>
          links
            .filter((link) => link.closest(exempt) === null)
            .map((link) => ({ text: link.textContent, line: getComputedStyle(link).textDecorationLine })),
        EXEMPT
      )
  // What the page loads itself fills a moment after it opens, and a failed run reaches the dashboard a moment after it is made
  await expect(async () => {
    await page.goto(path)
    await expect(page.getByRole('main'), path).toBeVisible({ timeout: 2_000 })
    expect((await read()).length, `${path} has no link in a list`).toBeGreaterThanOrEqual(minimum)
  }).toPass({ timeout: 30_000 })
  for (const link of await read()) expect(link.line, `${path}: “${link.text ?? ''}”`).toContain('underline')
}

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`the links of the lists in ${language}, ${scheme}`, () => {
      test.use({ colorScheme: scheme })

      test('are underlined in the cabinet and in the admin area', async ({ page }) => {
        await adminOf(page, language, ['dashboard.view', 'bots.view', 'runs.view', 'users.view'])
        const { id } = await makePublishingBot(page, language)
        await failedRun(page, id, `the model is down ${id}`)

        await expectUnderlined(page, `/${language}/app/bots`, 1)
        await expectUnderlined(page, `/${language}/app/bots/${id}`, 1)
        await expectUnderlined(page, `/${language}/app/bots/${id}/runs`, 1)
        await expectUnderlined(page, `/${language}/admin/bots`, 0)
        await expectUnderlined(page, `/${language}/admin/bots/${id}`, 1)
        await expectUnderlined(page, `/${language}/admin/dashboard`, 1)
      })
    })
  }
}
