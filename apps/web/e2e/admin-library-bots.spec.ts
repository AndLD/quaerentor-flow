import { randomUUID } from 'node:crypto'
import { type Browser, expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, createAccount, signInThroughApi } from './support/account'
import { adminOf } from './support/admin'
import { makeBot, publishInLibrary } from './support/bots'
import { fitsDevice } from './support/device-width'
import { expectUsableOnPhone, PHONE_WIDTH } from './support/phone'

// The bots library in the admin area (task 25.7), not the library of sources: the list of the bots with their owners and counts, the block of a
// bot, its place among the promoted and on the landing page, and the right to publish on a user's page, in the three languages, on the desktop
// and at the phone's width. A bot is named with the token of this run, so that the other specs' bots are never read. What the API says of a bot to
// the public is read at its address, which does not depend on whether the library's page is visible.

const RUN = randomUUID().slice(0, 6)
const LANGUAGES = ['uk', 'en', 'ru'] as const satisfies readonly AccountLanguage[]
const PERMISSIONS = ['bots_library.view', 'bots_library.manage', 'users.view']

/** A person who made a bot and shows it in the library, in a browser of their own: the bot's id, the person's id and email. */
async function maker(
  browser: Browser,
  language: AccountLanguage,
  name: string
): Promise<{ bot: string; user: string; email: string }> {
  const context = await browser.newContext()
  const page = await context.newPage()
  const account = await createAccount(page.request, language, { label: 'maker' })
  await signInThroughApi(page, account)
  const bot = await makeBot(page, language, name)
  await publishInLibrary(page, bot, {
    tags: [`tag-${name.toLowerCase().replaceAll(' ', '-')}`],
    description: 'A bot of the spec'
  })
  const { id: user } = (await (await page.request.get('/api/account')).json()) as { id: string }
  await context.close()
  return { bot, user, email: account.email }
}

/** Where the page stands: no sideways scroll, and on a phone everything is large enough to press and nothing lies under another. */
async function expectFits(page: Page, where: string): Promise<void> {
  expect(await fitsDevice(page), `${where} fits the screen`).toBe(true)
  if ((page.viewportSize()?.width ?? 0) <= PHONE_WIDTH + 25) await expectUsableOnPhone(page, where)
}

const publicStatus = async (page: Page, bot: string): Promise<number> =>
  (await page.request.get(`/api/bots-library/bots/${bot}`)).status()

for (const language of LANGUAGES) {
  const text = messages[language].AdminBotsLibrary
  const right = messages[language].AdminUsers.publishRight
  // The account of an admin is in Ukrainian or English; the page is read in the language of the address
  const account = language === 'ru' ? 'en' : language

  test.describe(`the bots library of the admin area in ${language}`, () => {
    test('is closed to an admin without its permission, and lists the bots with their owners to one who has it', async ({
      browser,
      page
    }) => {
      const { email } = await maker(browser, language, `Weather ${RUN}-${language}`)
      // Another admin, of the sources library and of the bots, has no page of the bots library
      const lesser = await (await browser.newContext()).newPage()
      await adminOf(lesser, account, ['bots.view', 'library.manage'])
      expect((await lesser.goto(`/${language}/admin/bots-library`))?.status()).toBe(404)
      await lesser.goto(`/${language}/admin`)
      await expect(lesser.getByRole('link', { name: messages[language].Admin.botsLibrary })).toHaveCount(0)

      await adminOf(page, account, PERMISSIONS)
      await page.goto(`/${language}/admin/bots-library`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(messages[language].Admin.botsLibraryPage.title)
      await expect(page.getByRole('region', { name: text.figures })).toBeVisible()
      await expectFits(page, 'the bots library of the admin area')
      await page.getByLabel(text.searchLabel).fill(`Weather ${RUN}-${language}`)
      await page.getByRole('button', { name: text.search, exact: true }).click()
      const card = page.getByRole('listitem').filter({ hasText: `Weather ${RUN}-${language}` })
      await expect(card).toHaveCount(1)
      // The owner of a bot published anonymously is seen here, and nowhere in what the public reads
      await expect(card).toContainText(email)
      await expect(card).toContainText(text.anonymous)
      await expectFits(page, 'the list of the bots library')
    })

    test('blocks a bot with a reason, which the public does not see any more, and ends the block', async ({
      browser,
      page
    }) => {
      const { bot } = await maker(browser, language, `Blocked ${RUN}-${language}`)
      await adminOf(page, account, PERMISSIONS)
      await page.goto(`/${language}/admin/bots-library`)
      await page.getByLabel(text.searchLabel).fill(`Blocked ${RUN}-${language}`)
      await page.getByRole('button', { name: text.search, exact: true }).click()
      const card = page.getByRole('listitem').filter({ hasText: `Blocked ${RUN}-${language}` })
      await expect(card).toHaveCount(1)
      expect(await publicStatus(page, bot)).toBe(200)

      await card.getByRole('button', { name: text.block }).click()
      await card
        .getByLabel(text.reasonLabel)
        .fill('A reason that is long enough to wrap on a phone, with an unbroken word: ' + 'x'.repeat(60))
      await expectFits(page, 'the form of a block')
      await card.getByRole('button', { name: text.blockNow }).click()
      await expect(card.getByText(text.state.blocked, { exact: true })).toBeVisible()
      await expect(card).toContainText('xxxxxxxxxx')
      expect(await publicStatus(page, bot)).toBe(404)
      await expectFits(page, 'a blocked bot')

      await card.getByRole('button', { name: text.unblock }).click()
      await card.getByRole('button', { name: text.unblockNow }).click()
      await expect(card.getByText(text.state.public, { exact: true })).toBeVisible()
      expect(await publicStatus(page, bot)).toBe(200)
    })

    test('sets and takes away the places among the promoted and on the landing page', async ({ browser, page }) => {
      const { bot } = await maker(browser, language, `Placed ${RUN}-${language}`)
      await adminOf(page, account, PERMISSIONS)
      await page.goto(`/${language}/admin/bots-library`)
      await page.getByLabel(text.searchLabel).fill(`Placed ${RUN}-${language}`)
      await page.getByRole('button', { name: text.search, exact: true }).click()
      const card = page.getByRole('listitem').filter({ hasText: `Placed ${RUN}-${language}` })
      await expect(card).toHaveCount(1)

      try {
        await card.getByLabel(text.promotion.label).fill('2')
        await card.getByRole('button', { name: text.promotion.set }).click()
        await expect(card.getByRole('button', { name: text.promotion.take })).toBeVisible()
        await card.getByLabel(text.landing.label).fill('1')
        await card.getByRole('button', { name: text.landing.set }).click()
        await expect(card.getByRole('button', { name: text.landing.take })).toBeVisible()
        await expectFits(page, 'a bot with its places')

        // The places are read again by the next search
        await page.getByLabel(text.showLabel).selectOption('promoted')
        await page.getByRole('button', { name: text.search, exact: true }).click()
        await expect(page.getByRole('listitem').filter({ hasText: `Placed ${RUN}-${language}` })).toHaveCount(1)
      } finally {
        // The promoted stand first in the library, which other specs read: the place is taken away whatever happened
        await page.request.delete(`/api/admin/bots-library/${bot}/promotion`)
        await page.request.delete(`/api/admin/bots-library/${bot}/landing`)
      }
    })

    test('takes the right to publish on the page of the user, which hides their bots at once, and gives it back', async ({
      browser,
      page
    }) => {
      const { bot, user } = await maker(browser, language, `Right ${RUN}-${language}`)
      await adminOf(page, account, PERMISSIONS)
      await page.goto(`/${language}/admin/users/${user}`)
      await expect(page.getByRole('region', { name: right.title })).toBeVisible()
      await expectFits(page, 'the page of a user')
      expect(await publicStatus(page, bot)).toBe(200)

      const card = page.getByRole('region', { name: right.title })
      await card.getByRole('button', { name: right.take }).click()
      await card.getByLabel(right.reasonLabel).fill('Abuse')
      await card.getByRole('button', { name: right.takeNow }).click()
      await expect(card.getByRole('button', { name: right.give })).toBeVisible()
      await expect(card).toContainText('Abuse')
      expect(await publicStatus(page, bot)).toBe(404)
      await expectFits(page, 'the right taken')

      await card.getByRole('button', { name: right.give }).click()
      await card.getByRole('button', { name: right.giveNow }).click()
      await expect(card.getByRole('button', { name: right.take })).toBeVisible()
      expect(await publicStatus(page, bot)).toBe(200)
    })
  })
}
