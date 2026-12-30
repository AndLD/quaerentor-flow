import { expect, type Locator, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type Language } from './support/account'
import { adminOf } from './support/admin'
import { makeBot } from './support/bots'
import { fitsDevice } from './support/device-width'
import { joinChat, seedReader } from './support/readers'
import { expectTable } from './support/table'

// The page of the readers in the admin area (task 27.3): a link made and copied by its two addresses, cancelled after a question; the list with what an
// admin does with each person; the clean-up, off until it is turned on after its warning. The specs share one API, so a spec leaves the clean-up off.

const HASH = /^[\w-]{43}$/

async function copied(page: Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText())
}

const rowOf = (page: Page, nickname: string): Locator => page.getByRole('row').filter({ hasText: nickname })

/** The heading of the folded list of the links: found by the words before the count, which the spec does not know. */
const linksFoldOf = (page: Page, words: string): Locator =>
  page.getByRole('button', { name: words.split('{count}')[0] ?? words })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const t = messages[language].AdminReaders

  test.describe(`the readers of the admin area in ${language}`, () => {
    test('makes a link for a bot, copies its two addresses, and cancels it after a question', async ({ page }) => {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
      await adminOf(page, language, ['readers.view', 'readers.manage'])
      const name = `Reader news ${Math.random().toString(36).slice(2, 8)}`
      const bot = await makeBot(page, language, name)
      await page.goto(`/${language}/admin/readers`)
      expect(await fitsDevice(page)).toBe(true)

      await page.getByLabel(t.forLabel, { exact: true }).selectOption({ label: name })
      await expect(page.getByLabel(t.languageLabel)).toHaveValue(language)
      await page.getByRole('button', { name: t.make }).click()
      const made = page.getByRole('region', { name: t.madeTitle })
      await expect(made).toBeVisible()
      // The Telegram link stands first, each with a line of what the person will see
      const buttons = made.getByRole('button')
      await expect(buttons).toHaveText([t.copyTelegram, t.copySite])
      await expect(made.getByText(t.copyTelegramLine)).toBeVisible()
      await expect(made.getByText(t.copySiteLine)).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)

      await made.getByTestId('copy-telegram').click()
      await expect(made.getByText(t.copied)).toBeVisible()
      const telegram = new URL(await copied(page))
      expect(telegram.hostname).toBe('t.me')
      const code = telegram.searchParams.get('start') ?? ''
      expect(code).toMatch(HASH)
      await made.getByTestId('copy-site').click()
      await expect(made.getByText(t.copied)).toBeVisible()
      const site = new URL(await copied(page))
      expect(site.pathname).toBe(`/${language}/invite/${code}`)

      // The list never carries the code; a button of a row asks for it when it is pressed, and a link of the bot is listed with the bot
      const listed = (await (await page.request.get('/api/admin/readers/links')).json()) as {
        links: { id: string; botId: string | null }[]
      }
      const list = JSON.stringify(listed)
      expect(list).not.toContain(code)
      expect(listed.links.some((link) => link.botId === bot)).toBe(true)
      // The list is folded, with its count in the heading; the link just made stays in view above it
      const fold = linksFoldOf(page, t.linksFold)
      await expect(fold).toHaveAttribute('aria-expanded', 'false')
      await expect(page.getByRole('table', { name: t.linksTable })).toBeHidden()
      await expect(made).toBeVisible()
      await fold.click()
      await expect(page.getByRole('table', { name: t.linksTable })).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)
      const row = page.getByRole('row').filter({ hasText: name })
      await row.getByTestId('copy-telegram').click()
      await expect(row.getByText(t.copied)).toBeVisible()
      expect(await copied(page)).toBe(telegram.toString())

      // Cancel asks first; "Cancel" of the question changes nothing
      await row.getByRole('button', { name: t.cancelLink }).click()
      await expect(page.getByText(t.cancelQuestion)).toBeVisible()
      await page.getByRole('button', { name: t.cancel, exact: true }).click()
      await expect(page.getByText(t.cancelQuestion)).toHaveCount(0)
      await row.getByRole('button', { name: t.cancelLink }).click()
      await row.getByRole('button', { name: t.cancelConfirm }).click()
      await expect(row.getByText(t.linkState.cancelled)).toBeVisible()
      await expect(row.getByTestId('copy-telegram')).toHaveCount(0)
      const after = (await (await page.request.get('/api/admin/readers/links')).json()) as {
        links: { botId: string; cancelledAt: string | null }[]
      }
      expect(after.links.find((link) => link.botId === bot)?.cancelledAt).not.toBeNull()
      expect(
        (
          await page.request.get(
            `/api/admin/readers/links/${listed.links.find((link) => link.botId === bot)?.id ?? ''}`
          )
        ).status()
      ).toBe(404)
    })

    test('lists the readers and the person who joined their own chat, and does what an admin may do with each', async ({
      page
    }) => {
      const admin = await adminOf(page, language, ['readers.view', 'readers.manage'])
      const tag = Math.random().toString(36).slice(2, 8)
      await seedReader(page, { nickname: `act${tag}`, name: 'Active Reader' })
      await seedReader(page, { nickname: `stp${tag}`, name: 'Stopped Reader', state: 'stopped' })
      await seedReader(page, { nickname: `rem${tag}`, name: 'Removed Reader', state: 'removed', wantsBack: true })
      await joinChat(page, admin.email, `Chat ${tag}`)
      await page.goto(
        `/${language}/admin/readers?account=${((await (await page.request.get('/api/account')).json()) as { id: string }).id}`
      )
      // The page of an account shows that account's person alone
      await expect(page.getByText(t.filteredBy)).toBeVisible()
      await expect(page.getByRole('row').filter({ hasText: `Chat ${tag}` })).toBeVisible()
      await expect(rowOf(page, `act${tag}`)).toHaveCount(0)
      await rowOf(page, `Chat ${tag}`)
        .getByRole('button', { name: new RegExp(`^${t.manage}`) })
        .click()
      await expect(page.getByText(t.needLinkNone)).toBeVisible()
      await expect(page.getByRole('button', { name: t.removeReader, exact: true })).toHaveCount(0)
      await page.getByRole('button', { name: t.showAll }).click()
      await expect(page.getByText(t.filteredBy)).toHaveCount(0)

      await page.getByRole('searchbox').fill(tag)
      await page.getByRole('button', { name: t.filter, exact: true }).click()
      await expect(page.getByRole('table', { name: t.table }).getByRole('row')).toHaveCount(5)
      await expectTable(page, t.table, [
        t.columns.reader,
        t.columns.language,
        t.columns.since,
        t.columns.bots,
        t.columns.state,
        t.columns.account,
        t.columns.actions
      ])
      await expect(rowOf(page, `rem${tag}`).getByText(t.wantsBack)).toBeVisible()

      // A reader who stopped by themselves cannot be brought by an admin; the page offers a link
      const stopped = rowOf(page, `stp${tag}`)
      await stopped.getByRole('button', { name: new RegExp(`^${t.manage}`) }).click()
      await expect(stopped.getByText(t.needLinkStopped)).toBeVisible()
      await expect(stopped.getByRole('button', { name: t.addBack, exact: true })).toHaveCount(0)
      expect(await fitsDevice(page)).toBe(true)

      // A removed reader is added back at once
      const removed = rowOf(page, `rem${tag}`)
      await removed.getByRole('button', { name: new RegExp(`^${t.manage}`) }).click()
      await removed.getByRole('button', { name: t.addBack, exact: true }).click()
      await expect(removed.getByText(t.states.active).first()).toBeVisible()
      await expect(removed.getByText(t.wantsBack)).toHaveCount(0)

      // An active reader is removed after a question, then their record deleted after a question that says what an old link does
      const active = rowOf(page, `act${tag}`)
      await active.getByRole('button', { name: new RegExp(`^${t.manage}`) }).click()
      await active.getByRole('button', { name: t.removeReader, exact: true }).click()
      await expect(active.getByText(t.removeQuestion)).toBeVisible()
      await active.getByRole('button', { name: t.removeConfirm, exact: true }).click()
      await expect(active.getByText(t.states.removed).first()).toBeVisible()
      await active.getByRole('button', { name: t.deleteRecord, exact: true }).click()
      await expect(active.getByText(t.deleteQuestion)).toBeVisible()
      await active.getByRole('button', { name: t.deleteConfirm, exact: true }).click()
      await expect(rowOf(page, `act${tag}`)).toHaveCount(0)
    })

    test('says that an old link lets a person in again before the clean-up is turned on, and leaves it off', async ({
      page
    }) => {
      await adminOf(page, language, ['readers.view', 'readers.manage'])
      await page.goto(`/${language}/admin/readers`)
      // The state is read beside the button, with no window open
      await expect(page.getByTestId('cleanup-state')).toHaveText(t.cleanupIsOff)
      await expect(page.getByText(t.cleanupWarning)).toHaveCount(0)
      await page.getByRole('button', { name: t.cleanupOpen }).click()
      const window = page.getByRole('dialog', { name: t.cleanupTitle })
      await expect(window.getByText(t.cleanupWarning)).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)
      await window.getByRole('checkbox', { name: t.cleanupOn }).click()
      await window.getByRole('textbox', { name: t.cleanupDays }).fill('14')
      await window.getByRole('button', { name: t.cleanupSave, exact: true }).click()
      await expect(window.getByRole('alert').filter({ hasText: /14/ })).toBeVisible()
      expect(
        ((await (await page.request.get('/api/admin/readers/settings')).json()) as { cleanup: { enabled: boolean } })
          .cleanup.enabled
      ).toBe(false)
      await window.getByRole('button', { name: t.cleanupConfirm, exact: true }).click()
      await expect(page.getByText(t.cleanupSaved)).toBeVisible()
      await expect(window).toHaveCount(0)
      await expect(page.getByTestId('cleanup-state')).toContainText('14')
      // Left as it was found
      await page.getByRole('button', { name: t.cleanupOpen }).click()
      await window.getByRole('checkbox', { name: t.cleanupOn }).click()
      await window.getByRole('button', { name: t.cleanupSave, exact: true }).click()
      await expect(page.getByText(t.cleanupSaved)).toBeVisible()
      await expect(page.getByTestId('cleanup-state')).toHaveText(t.cleanupIsOff)
      expect(
        ((await (await page.request.get('/api/admin/readers/settings')).json()) as { cleanup: { enabled: boolean } })
          .cleanup.enabled
      ).toBe(false)
    })

    test('opens the bot of a reader from the table for an admin who may open bots, and names it for another', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['readers.view', 'readers.manage', 'bots.view'])
      const tag = Math.random().toString(36).slice(2, 8)
      const bot = await makeBot(page, language, `Linked ${tag}`)
      await seedReader(page, { nickname: `bot${tag}`, name: 'Bot Reader' })
      await page.goto(`/${language}/admin/readers`)
      await page.getByRole('searchbox').fill(tag)
      await page.getByRole('button', { name: t.filter, exact: true }).click()
      const row = rowOf(page, `bot${tag}`)
      await row.getByRole('button', { name: new RegExp(`^${t.manage}`) }).click()
      await row.getByLabel(t.chooseBot).selectOption({ label: `Linked ${tag}` })
      await row.getByRole('button', { name: t.add, exact: true }).click()
      const link = row.getByRole('link', { name: `Linked ${tag}` })
      await expect(link).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)
      await link.click()
      await expect(page).toHaveURL(new RegExp(`/${language}/admin/bots/${bot}$`))

      // Without bots.view the name is plain text
      const other = await (await browser.newContext()).newPage()
      await adminOf(other, language, ['readers.view'])
      await other.goto(`/${language}/admin/readers`)
      await other.getByRole('searchbox').fill(tag)
      await other.getByRole('button', { name: t.filter, exact: true }).click()
      await expect(rowOf(other, `bot${tag}`).getByText(`Linked ${tag}`)).toBeVisible()
      await expect(rowOf(other, `bot${tag}`).getByRole('link')).toHaveCount(0)
    })

    test('reads for readers.view alone, and does not exist for an admin with neither permission', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['readers.view'])
      await page.goto(`/${language}/admin/readers`)
      await expect(
        page.getByRole('heading', { level: 1, name: messages[language].Admin.readersPage.title })
      ).toBeVisible()
      await expect(page.getByRole('button', { name: t.make })).toHaveCount(0)
      await expect(page.getByRole('button', { name: t.cleanupSave, exact: true })).toHaveCount(0)
      // The state of the clean-up is seen (the other specs turn it on for a while), with no button to change it
      await expect(page.getByTestId('cleanup-state')).toBeVisible()
      await expect(page.getByRole('button', { name: t.cleanupOpen })).toHaveCount(0)
      expect((await page.request.post('/api/admin/readers/links', { data: { language } })).status()).toBe(403)

      const other = await (await browser.newContext()).newPage()
      await adminOf(other, language, ['users.view'])
      await other.goto(`/${language}/admin/readers`)
      await expect(other.getByRole('heading', { level: 1 })).toHaveText(messages[language].NotFound.title)
      expect((await other.request.post('/api/admin/readers/search', { data: {} })).status()).toBe(403)
    })
  })
}
