import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, createAccount, signInThroughApi } from './support/account'
import { makeBot, publishInLibrary } from './support/bots'
import { fitsDevice } from './support/device-width'
import { expectUsableOnPhone, PHONE_WIDTH } from './support/phone'

// A bot in the bots library is a snapshot (I-199), by the page: its user changes the bot, the library shows it as it was and the page of the bot's library
// says what differs, the user presses "Update in the library", and the library shows what was saved. The public side is read from the API's open routes,
// which hold whatever the visibility of the website's pages is. At the phone's width and on the desktop, in the three languages.

const LANGUAGES = ['uk', 'en', 'ru'] as const satisfies readonly AccountLanguage[]

/** The page fits the screen, and on a phone everything is large enough to press and nothing lies under another. */
async function expectFits(page: Page, where: string): Promise<void> {
  expect(await fitsDevice(page), `${where} fits the screen`).toBe(true)
  if ((page.viewportSize()?.width ?? 0) <= PHONE_WIDTH + 25) await expectUsableOnPhone(page, where)
}

const publicBot = async (page: Page, id: string): Promise<{ name: string; tags: string[]; description: string }> =>
  (await (await page.request.get(`/api/bots-library/bots/${id}`)).json()) as {
    name: string
    tags: string[]
    description: string
  }

for (const language of LANGUAGES) {
  const text = messages[language].Bots.library
  const differences = messages[language].LibraryDifference

  test.describe(`the snapshot of a bot in the bots library in ${language}`, () => {
    test('shows what was published until the user updates it, and says what differs', async ({ page }) => {
      const account = await createAccount(page.request, language, { label: 'snapshot' })
      await signInThroughApi(page, account)
      const id = await makeBot(page, language, 'Snapshot news')
      await publishInLibrary(page, id, { tags: ['first'], description: 'The first words' })
      expect(await publicBot(page, id)).toMatchObject({
        name: 'Snapshot news',
        tags: ['first'],
        description: 'The first words'
      })

      // The bot is saved and renamed, and its profile edited: the library shows none of it
      const { version, configuration } = (await (await page.request.get(`/api/bots/${id}`)).json()) as {
        version: number
        configuration: object
      }
      expect(
        (
          await page.request.put(`/api/bots/${id}`, {
            data: { version, name: 'Renamed news', configuration: { ...configuration, tags: ['second'] } }
          })
        ).ok()
      ).toBe(true)
      expect(
        (await page.request.put(`/api/bots/${id}/profile`, { data: { description: 'The second words' } })).ok()
      ).toBe(true)
      expect(await publicBot(page, id)).toMatchObject({
        name: 'Snapshot news',
        tags: ['first'],
        description: 'The first words'
      })

      // The page says what differs, in the words of the places, and offers the button
      await page.goto(`/${language}/app/bots/${id}/library`)
      await expect(page.getByTestId('snapshot-made')).toBeVisible()
      const differs = page.getByTestId('snapshot-differs')
      await expect(differs).toContainText(differences.name)
      await expect(differs).toContainText(differences.tags)
      await expect(differs).toContainText(differences.description)
      await expect(page.getByTestId('hide-runs')).toBeVisible()
      await expectFits(page, 'the page of the library with a difference')

      // The press makes the library show what was saved; the page then says that nothing differs
      await page.getByRole('button', { name: text.snapshot.update, exact: true }).click()
      await expect(page.getByTestId('snapshot-upToDate')).toBeVisible()
      await expect(page.getByRole('button', { name: text.snapshot.update, exact: true })).toHaveCount(0)
      expect(await publicBot(page, id)).toMatchObject({
        name: 'Renamed news',
        tags: ['second'],
        description: 'The second words'
      })
      await expectFits(page, 'the page of the library after the update')
    })

    test('holds at once what is not in the snapshot: the history of runs, and taking the bot out', async ({ page }) => {
      const account = await createAccount(page.request, language, { label: 'snapshot-now' })
      await signInThroughApi(page, account)
      const id = await makeBot(page, language, 'Hidden history')
      await publishInLibrary(page, id, {})

      await page.goto(`/${language}/app/bots/${id}/library`)
      // The box is the page's own state, which the answer of the API sets: a press, then the box is read
      await page.getByLabel(text.publish.hideRuns).click()
      await expect(page.getByLabel(text.publish.hideRuns)).toBeChecked()
      const runs = (await (await page.request.get(`/api/bots-library/bots/${id}/runs`)).json()) as {
        runs: unknown[]
        hidden: boolean
      }
      expect(runs).toEqual({ runs: [], hidden: true })
      await expectFits(page, 'the page of the library with the history hidden')

      // Shown again: the box is cleared, and the history is open to the public once more
      await page.getByLabel(text.publish.hideRuns).click()
      await expect(page.getByLabel(text.publish.hideRuns)).not.toBeChecked()
      const shown = (await (await page.request.get(`/api/bots-library/bots/${id}/runs`)).json()) as { hidden: boolean }
      expect(shown.hidden).toBe(false)
      await page.getByLabel(text.publish.hideRuns).click()
      await expect(page.getByLabel(text.publish.hideRuns)).toBeChecked()

      await page.getByLabel(text.publish.switch).click()
      await expect(page.getByText(text.publish.status.off)).toBeVisible()
      expect((await page.request.get(`/api/bots-library/bots/${id}`)).status()).toBe(404)
    })

    test('updates by itself unless its user switches that off, by a checkbox that is on by default (I-203)', async ({
      page
    }) => {
      const account = await createAccount(page.request, language, { label: 'auto-update' })
      await signInThroughApi(page, account)
      const id = await makeBot(page, language, 'Following news')
      await publishInLibrary(page, id, {})
      const stored = async (): Promise<boolean> =>
        ((await (await page.request.get(`/api/bots/${id}/profile`)).json()) as { autoUpdate: boolean }).autoUpdate

      await page.goto(`/${language}/app/bots/${id}/library`)
      const box = page.getByLabel(text.publish.autoUpdate)
      await expect(box).toBeChecked()
      await expect(page.getByTestId('auto-update')).toContainText(text.publish.autoUpdateHint)
      expect(await stored()).toBe(true)
      await expectFits(page, 'the page of the library with the update by itself on')

      // Off: the answer of the API sets the box, and it holds after the page is read again
      await box.click()
      await expect(box).not.toBeChecked()
      expect(await stored()).toBe(false)
      await page.reload()
      await expect(page.getByLabel(text.publish.autoUpdate)).not.toBeChecked()
      await expectFits(page, 'the page of the library with the update by itself off')

      await page.getByLabel(text.publish.autoUpdate).click()
      await expect(page.getByLabel(text.publish.autoUpdate)).toBeChecked()
      expect(await stored()).toBe(true)
    })
  })
}
