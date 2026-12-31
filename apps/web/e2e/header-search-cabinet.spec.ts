import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'
import { finderField, finderTexts } from './support/finder'
import { messages } from '../src/i18n/messages'

// I-246: the cabinet's search in its header: pages, settings and the user's own bots, matched in the browser, with the link leading to the card.

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const texts = finderTexts(language)
  const entries = messages[language].Finder.entries

  test.describe(`the cabinet's search in ${language}`, () => {
    test('asks the server once and sends no letter, leads straight to the only bot’s card, and finds a bot by its name', async ({
      page
    }) => {
      await signedInAccount(page, language)
      const botId = await makeBot(page, language, 'Energy news')
      await page.goto(`/${language}/app`)
      const asked: string[] = []
      page.on('request', (request) => asked.push(request.url()))

      const field = await finderField(page, language)
      await field.click()
      await field.pressSequentially(entries['cabinet-bot-search-topics'].name.toLowerCase(), { delay: 20 })
      await expect(page.getByRole('option').first()).toContainText(entries['cabinet-bot-search-topics'].name)
      expect(asked.filter((url) => url.endsWith('/finder'))).toHaveLength(1)
      expect(
        asked.filter((url) =>
          url
            .toLowerCase()
            .includes(encodeURIComponent(entries['cabinet-bot-search-topics'].name.toLowerCase().slice(0, 3)))
        )
      ).toEqual([])

      await page.getByRole('option').first().click()
      await expect(page).toHaveURL(new RegExp(`/${language}/app/bots/${botId}/search#topics$`))
      await expect(page.locator('#topics')).toBeInViewport()
      await expect(page.locator('#topics')).toHaveAttribute('data-landed', '')

      const again = await finderField(page, language)
      await again.click()
      await again.fill('energy')
      await page.getByRole('option', { name: /Energy news/ }).click()
      await expect(page).toHaveURL(new RegExp(`/${language}/app/bots/${botId}$`))
    })

    test('says that nothing is found, forgives a slip, and is not in the header of a page outside the areas', async ({
      page
    }) => {
      await signedInAccount(page, language)
      await page.goto(`/${language}/app`)
      const field = await finderField(page, language)
      await field.click()
      await field.fill('qqqqqqq')
      await expect(page.getByRole('status').filter({ hasText: texts.none })).toHaveCount(1)
      await field.fill(entries['cabinet-settings-security'].name.slice(0, -1) + 'z')
      await expect(page.getByRole('option').first()).toContainText(
        entries['cabinet-settings-security'].name.slice(0, 3)
      )
      await field.press('Escape')
      await noOverflow(page)

      await page.goto(`/${language}`)
      await expect(page.getByRole('combobox', { name: texts.label })).toHaveCount(0)
      await expect(page.getByRole('button', { name: texts.open, exact: true })).toHaveCount(0)
    })

    test('has an open list that axe finds nothing wrong with, and covers the width of a phone', async ({ page }) => {
      await signedInAccount(page, language)
      await page.goto(`/${language}/app`)
      const field = await finderField(page, language)
      await field.click()
      await field.fill(entries['cabinet-settings'].name.slice(0, 4))
      await expect(page.getByRole('option').first()).toBeVisible()
      const box = await field.boundingBox()
      const width = page.viewportSize()?.width ?? 0
      if (width < 768) expect((box?.width ?? 0) + (box?.x ?? 0) * 2).toBeGreaterThan(width - 80)
      const results = await new AxeBuilder({ page }).include('header').analyze()
      expect(results.violations).toEqual([])
    })
  })
}
