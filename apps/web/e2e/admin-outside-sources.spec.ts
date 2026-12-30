import { randomUUID } from 'node:crypto'
import { expect, type Locator, type Page, test } from '@playwright/test'
import { adminOf } from './support/admin'
import type { Language } from './support/account'
import { fitsDevice } from './support/device-width'
import { expectTable } from './support/table'
import { messages } from '../src/i18n/messages'

// The page of the outside sources in the admin area (task 28.5). The limits are the service's one state, which the specs of both widths change side by side, so each
// test changes the limit of a host of its own, which never resolves (RFC 6761) and so is never asked by anything else; Google News, which every bot reads,
// is only looked at.

/** A host of this test alone: the page lists it because an admin gave it a limit, though no request was ever made to it. */
const hostOf = (): string => `e2e-${randomUUID().slice(0, 8)}.invalid`

const NOTHING = { pause: null, perMinute: null, perHour: null, atOnce: null }

/** The card of a source, in the language of the page. */
const cardOf = (page: Page, host: string): Locator => page.getByRole('region', { name: host })

/** Opens the form of the limit of a source, which the page folds for the hosts. */
async function openForm(card: Locator, text: (typeof messages)['en']['AdminOutsideSources']): Promise<void> {
  const form = card.getByRole('form')
  if (!(await form.isVisible())) await card.getByText(text.changeLimit, { exact: true }).click()
  await expect(form).toBeVisible()
}

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = messages[language].AdminOutsideSources

  test.describe(`the outside sources of the admin area in ${language}`, () => {
    test('lists the sources that have a name, with their counts and the fetching servers, at the width of the device', async ({
      page
    }) => {
      await adminOf(page, language, ['outside.manage'])
      await page.goto(`/${language}/admin/outside-sources`)

      expect(await fitsDevice(page)).toBe(true)
      const google = cardOf(page, 'Google News')
      await expect(google).toBeVisible()
      await expect(
        google.getByRole('table', { name: text.countsLabel.replace('{source}', 'google-news') })
      ).toBeVisible()
      await expectTable(page, text.fetchers.title, [
        text.fetchers.columns.name,
        text.fetchers.columns.address,
        text.fetchers.columns.state,
        text.fetchers.columns.reads,
        text.fetchers.columns.day
      ])
      await expect(page.getByRole('table', { name: text.fetchers.title })).toContainText(text.fetchers.main)
    })

    test('switches a limit off and on, puts the default back, and keeps what it saved after a reload; each change is in the audit log', async ({
      page
    }) => {
      await adminOf(page, language, ['outside.manage', 'audit.view'])
      const host = hostOf()
      expect(
        (
          await page.request.put(`/api/admin/outside-sources/${host}/limit`, {
            data: { ...NOTHING, perMinute: 30, tries: 3 }
          })
        ).ok()
      ).toBe(true)
      await page.goto(`/${language}/admin/outside-sources`)
      expect(await fitsDevice(page)).toBe(true)
      const card = cardOf(page, host)
      await expect(card.getByTestId(`limit-${host}`)).toContainText('30')

      await openForm(card, text)
      await card.getByRole('button', { name: text.limit.switchOff }).click()
      await expect(card.getByTestId(`limit-${host}`)).toContainText(text.nothingHoldsBack)
      await expect(card.getByRole('button', { name: text.limit.switchOn })).toBeVisible()
      await page.reload()
      await expect(cardOf(page, host).getByTestId(`limit-${host}`)).toContainText(text.nothingHoldsBack)

      await openForm(cardOf(page, host), text)
      await cardOf(page, host).getByRole('button', { name: text.limit.switchOn }).click()
      await expect(cardOf(page, host).getByTestId(`limit-${host}`)).not.toContainText(text.nothingHoldsBack)
      expect(await fitsDevice(page)).toBe(true)

      await cardOf(page, host).getByRole('button', { name: text.limit.putBack }).click()
      await expect(cardOf(page, host).getByText(text.isDefault)).toBeVisible()
      await expect(cardOf(page, host).getByTestId(`limit-${host}`)).toContainText(text.nothingHoldsBack)

      const audited = await page.request.post('/api/admin/audit/search', { data: { target: host } })
      expect(audited.ok()).toBe(true)
      const log = JSON.stringify(await audited.json())
      for (const action of ['outside_limit.set', 'outside_limit.reset']) expect(log).toContain(action)
      expect(log).not.toMatch(/token|secret/)
    })

    test('refuses a pause whose start is over its end, and one that is longer than 60 seconds, with the reason, and then saves a good limit', async ({
      page
    }) => {
      await adminOf(page, language, ['outside.manage'])
      const host = hostOf()
      expect(
        (
          await page.request.put(`/api/admin/outside-sources/${host}/limit`, {
            data: { ...NOTHING, atOnce: 1, tries: 3 }
          })
        ).ok()
      ).toBe(true)
      await page.goto(`/${language}/admin/outside-sources`)
      const card = cardOf(page, host)
      await openForm(card, text)

      await card.getByRole('textbox', { name: text.limit.pauseFrom }).fill('4')
      await card.getByRole('textbox', { name: text.limit.pauseTo }).fill('2')
      await card.getByRole('button', { name: text.limit.save }).click()
      await expect(card.getByText(text.limit.errors.pauseOrder)).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)

      await card.getByRole('textbox', { name: text.limit.pauseTo }).fill('61')
      await card.getByRole('textbox', { name: text.limit.pauseFrom }).fill('1')
      await card.getByRole('button', { name: text.limit.save }).click()
      await expect(card.getByText(text.limit.errors.pauseLong.replace('{seconds, number}', '60'))).toBeVisible()

      await card.getByRole('textbox', { name: text.limit.pauseTo }).fill('2.5')
      await card.getByRole('textbox', { name: text.limit.tries }).fill('5')
      await card.getByRole('button', { name: text.limit.save }).click()
      await expect(card.getByTestId(`limit-${host}`)).toContainText(/2[.,]5/)
      await page.reload()
      await expect(cardOf(page, host).getByTestId(`limit-${host}`)).toContainText(/2[.,]5/)
      const stored = (await (await page.request.get('/api/admin/outside-sources')).json()) as {
        hosts: { id: string; limit: { pause: unknown; tries: number } }[]
      }
      expect(stored.hosts.find(({ id }) => id === host)?.limit).toEqual({
        pause: { fromMs: 1000, toMs: 2500 },
        perMinute: null,
        perHour: null,
        atOnce: 1,
        tries: 5
      })
    })

    test('is not found for an admin without the permission, and the API refuses them', async ({ page }) => {
      await adminOf(page, language, ['requests.view'])
      await page.goto(`/${language}/admin/outside-sources`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(messages[language].NotFound.title)
      for (const [method, path] of [
        ['get', '/api/admin/outside-sources'],
        ['put', '/api/admin/outside-sources/google-news/limit'],
        ['delete', '/api/admin/outside-sources/google-news/limit'],
        ['delete', '/api/admin/outside-sources/google-news/pause']
      ] as const) {
        expect(
          (await page.request[method](path, method === 'put' ? { data: { ...NOTHING, tries: 3 } } : {})).status()
        ).toBe(403)
      }
    })
  })
}
