import { randomUUID } from 'node:crypto'
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { LOCALE_NAMES } from '../src/i18n/locales'
import { type AccountLanguage, createAccount, signInThroughApi } from './support/account'
import { adminOf } from './support/admin'
import { makeBot, publishInLibrary } from './support/bots'
import { fitsDevice } from './support/device-width'
import { landingLists, setLandingList } from './support/landing-lists'
import { expectUsableOnPhone, PHONE_WIDTH } from './support/phone'
import { picture } from './support/pictures'

// The bots of the landing page for each language, in the admin area (I-234): the two views of the same lists on the desktop and at the phone's width, an
// order made by dragging with a mouse, by a finger and by the keyboard, a second admin who is told that the list changed, and the order given to all the
// languages. The landing page itself, read in two languages, is the spec of the bots library's (it runs by itself, as it reads the page). The lists of a
// language that this spec makes are those of no other spec, and the bots are named with the token of this run; what it makes is taken away at its end.
// Each run language has a second list of its own (`SECOND`), where the second view ticks a bot. The spec runs by itself and in order (playwright.config.ts): the lists of the
// six languages are the service's, which the desktop's run and the phone's would share.

test.describe.configure({ mode: 'default' })

const RUN = randomUUID().slice(0, 6)
const LANGUAGES = ['uk', 'en', 'ru'] as const satisfies readonly AccountLanguage[]
const SECOND = { uk: 'de', en: 'fr', ru: 'pl' } as const
const PERMISSIONS = ['bots_library.view', 'bots_library.manage']

/** A person who made a bot and shows it in the library, in a browser of their own: the bot's id. */
async function maker(browser: Browser, language: AccountLanguage, name: string): Promise<string> {
  const context = await browser.newContext()
  const page = await context.newPage()
  const account = await createAccount(page.request, language, { label: 'maker' })
  await signInThroughApi(page, account)
  const bot = await makeBot(page, language, name)
  await publishInLibrary(page, bot, { tags: [`tag-${RUN}`], description: 'A bot of the spec' })
  await context.close()
  return bot
}

/** Where the page stands: no sideways scroll, and on a phone everything is large enough to press and nothing lies under another. */
async function expectFits(page: Page, where: string): Promise<void> {
  expect(await fitsDevice(page), `${where} fits the screen`).toBe(true)
  if ((page.viewportSize()?.width ?? 0) <= PHONE_WIDTH + 25) await expectUsableOnPhone(page, where)
}

/** The names of the bots of the list that the first view shows, in the order it shows them. */
const namesOf = async (card: Locator): Promise<(string | null)[]> =>
  card.getByTestId('landing-bot').locator('[data-selectable]').allTextContents()

/** A finger, as Chromium makes one from the touches that the protocol sends: it presses at a point, moves to another and lifts. */
async function touchDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  const session = await page.context().newCDPSession(page)
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
  for (let step = 1; step <= 8; step += 1) {
    const at = { x: from.x + ((to.x - from.x) * step) / 8, y: from.y + ((to.y - from.y) * step) / 8 }
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at] })
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await session.detach()
}

const centreOf = async (locator: Locator): Promise<{ x: number; y: number }> => {
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.boundingBox()
  if (box === null) throw new Error('the control has no box')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

for (const language of LANGUAGES) {
  const text = messages[language].AdminBotsLibrary.landingLists
  const account = language === 'ru' ? 'en' : language
  const second = SECOND[language]
  const withName = (template: string, name: string): string => template.replace('{name}', name)

  test.describe(`the landing page's lists of bots in the admin area in ${language}`, () => {
    test('shows both views of the same lists, and a change in one is in the other, on the desktop and on a phone', async ({
      browser,
      page
    }) => {
      test.setTimeout(120_000)
      const names = [`Alpha ${RUN}-${language}`, `Beta ${RUN}-${language}`, `Gamma ${RUN}-${language}`]
      const [alpha, beta] = [
        await maker(browser, language, names[0] ?? ''),
        await maker(browser, language, names[1] ?? '')
      ]
      await maker(browser, language, names[2] ?? '')
      await adminOf(page, account, PERMISSIONS)
      try {
        await page.goto(`/${language}/admin/bots-library`)
        const card = page.getByRole('region', { name: text.title })
        await expect(card).toBeVisible()
        await expectFits(page, 'the lists of the landing page')

        // The first view: a language is chosen, and its bots are added from a search, at the end
        await card.getByLabel(text.language).selectOption(language)
        await expect(card.getByTestId('landing-empty')).toBeVisible()
        for (const name of names.slice(0, 2)) {
          await card.getByLabel(text.add.searchLabel).fill(name)
          await card.getByRole('button', { name: text.add.search, exact: true }).click()
          await card.getByRole('button', { name: withName(text.add.add, name) }).click()
          await expect(card.getByTestId('landing-bot').filter({ hasText: name })).toHaveCount(1)
        }
        expect(await namesOf(card)).toEqual(names.slice(0, 2))
        await expect(card.getByTestId('landing-mark').first()).toHaveText(text.mark.shown)
        await expectFits(page, 'a list of the landing page')
        await picture(page, card, `${language}-by-language`)

        // The second view reads the same lists: each bot has its language ticked, with its place beside it
        await card.getByRole('tab', { name: text.view.bot }).click()
        const row = (name: string): Locator => card.getByTestId('landing-bot-row').filter({ hasText: name })
        await card.getByLabel(text.add.searchLabel).fill(`${RUN}-${language}`)
        await card.getByRole('button', { name: text.add.search, exact: true }).click()
        await expect(row(names[0] ?? '')).toHaveCount(1)
        const own = LOCALE_NAMES[language]
        await expect(row(names[0] ?? '').getByRole('checkbox', { name: own })).toBeChecked()
        await expect(
          row(names[1] ?? '')
            .getByTestId('landing-position')
            .first()
        ).toContainText('2')
        await expect(row(names[2] ?? '').getByRole('checkbox', { name: own })).not.toBeChecked()
        await expectFits(page, 'the lists by bot')
        await picture(page, card, `${language}-by-bot`)

        // A tick puts the third bot at the end of that list, and an untick takes it out and moves those below up
        await row(names[2] ?? '')
          .getByRole('checkbox', { name: own })
          .click()
        await expect(row(names[2] ?? '').getByTestId('landing-position')).toContainText('3')
        await row(names[0] ?? '')
          .getByRole('checkbox', { name: own })
          .click()
        await expect(
          row(names[1] ?? '')
            .getByTestId('landing-position')
            .first()
        ).toContainText('1')
        await expect(row(names[2] ?? '').getByTestId('landing-position')).toContainText('2')
        // A bot ticked again goes to the end
        await row(names[0] ?? '')
          .getByRole('checkbox', { name: own })
          .click()
        await expect(
          row(names[0] ?? '')
            .getByTestId('landing-position')
            .first()
        ).toContainText('3')
        // Another language's list is its own: a tick there changes none of this one
        await row(names[1] ?? '')
          .getByRole('checkbox', { name: LOCALE_NAMES[second] })
          .click()
        await expect(row(names[1] ?? '').getByRole('checkbox', { name: LOCALE_NAMES[second] })).toBeChecked()

        // What the second view did is in the first
        await card.getByRole('tab', { name: text.view.language }).click()
        await card.getByLabel(text.language).selectOption(language)
        expect(await namesOf(card)).toEqual([names[1], names[2], names[0]])
        await card.getByLabel(text.language).selectOption(second)
        expect(await namesOf(card)).toEqual([names[1]])
        await expectFits(page, 'a list of the landing page after a tick')

        // The lists are the API's: a reload reads them as they were saved
        await page.reload()
        await page.getByRole('region', { name: text.title }).getByLabel(text.language).selectOption(language)
        expect(await namesOf(page.getByRole('region', { name: text.title }))).toEqual([names[1], names[2], names[0]])
        expect(alpha).not.toBe(beta)
      } finally {
        await setLandingList(page.request, language, [])
        await setLandingList(page.request, second, [])
      }
    })

    test('moves a bot by the keyboard, by a mouse and by a finger, and saves each new order at once', async ({
      browser,
      page
    }, testInfo) => {
      test.setTimeout(120_000)
      const names = [`Delta ${RUN}-${language}`, `Epsilon ${RUN}-${language}`, `Zeta ${RUN}-${language}`]
      const ids: string[] = []
      for (const name of names) ids.push(await maker(browser, language, name))
      await adminOf(page, account, PERMISSIONS)
      try {
        await setLandingList(page.request, language, ids)
        await page.goto(`/${language}/admin/bots-library`)
        const card = page.getByRole('region', { name: text.title })
        await card.getByLabel(text.language).selectOption(language)
        expect(await namesOf(card)).toEqual(names)
        const saved = async (): Promise<string[]> => {
          const list = (await landingLists(page.request)).lists.find((one) => one.language === language)
          return list?.bots.map(({ botId }) => botId) ?? []
        }

        // The keyboard: the button "up" is reached and pressed with no mouse
        const up = card.getByRole('button', { name: withName(text.up, names[1] ?? '') })
        await up.focus()
        await page.keyboard.press('Enter')
        await expect.poll(saved).toEqual([ids[1], ids[0], ids[2]])
        expect(await namesOf(card)).toEqual([names[1], names[0], names[2]])
        const down = card.getByRole('button', { name: withName(text.down, names[1] ?? '') })
        await down.focus()
        await page.keyboard.press('Space')
        await expect.poll(saved).toEqual(ids)

        // Dragging by the handle: the first bot is dropped on the row of the last, with the pointer that the device has
        const handle = card.getByRole('button', { name: withName(text.drag, names[0] ?? '') })
        const target = card.getByTestId('landing-bot').last()
        const from = await centreOf(handle)
        const to = await centreOf(target)
        if (testInfo.project.name.startsWith('phone')) {
          await touchDrag(page, from, { x: from.x, y: to.y })
        } else {
          await page.mouse.move(from.x, from.y)
          await page.mouse.down()
          await page.mouse.move(from.x, (from.y + to.y) / 2, { steps: 6 })
          await page.mouse.move(from.x, to.y, { steps: 6 })
          await page.mouse.up()
        }
        await expect.poll(saved).toEqual([ids[1], ids[2], ids[0]])
        expect(await namesOf(card)).toEqual([names[1], names[2], names[0]])
        await expectFits(page, 'a list after dragging')
        await picture(page, card, `${language}-dragged`)

        // A bot is taken out, and the others move up
        await card.getByRole('button', { name: withName(text.takeOut, names[2] ?? '') }).click()
        await expect.poll(saved).toEqual([ids[1], ids[0]])
      } finally {
        await setLandingList(page.request, language, [])
      }
    })

    test('tells a second admin that the list changed, shows it as it is, and gives an order to all the languages', async ({
      browser,
      page
    }) => {
      test.setTimeout(120_000)
      const names = [`Eta ${RUN}-${language}`, `Theta ${RUN}-${language}`]
      const ids: string[] = []
      for (const name of names) ids.push(await maker(browser, language, name))
      await adminOf(page, account, PERMISSIONS)
      try {
        await setLandingList(page.request, language, ids)
        await setLandingList(page.request, second, [ids[1] ?? '', ids[0] ?? ''])
        await page.goto(`/${language}/admin/bots-library`)
        const card = page.getByRole('region', { name: text.title })
        await card.getByLabel(text.language).selectOption(language)

        // Another admin (the same account in another page) saves the list after this page read it
        const other = await page.context().newPage()
        await other.goto(`/${language}/admin/bots-library`)
        const otherCard = other.getByRole('region', { name: text.title })
        await otherCard.getByLabel(text.language).selectOption(language)
        await otherCard.getByRole('button', { name: withName(text.takeOut, names[0] ?? '') }).click()
        await expect(otherCard.getByTestId('landing-bot')).toHaveCount(1)

        await card.getByRole('button', { name: withName(text.down, names[0] ?? '') }).click()
        await expect(card.getByTestId('landing-changed')).toHaveText(text.changedMeanwhile)
        expect(await namesOf(card)).toEqual([names[1]])
        await expectFits(page, 'a list that changed meanwhile')

        // The order of this list is given to the other: the bot that it shares is first, and none is added or taken out
        await setLandingList(page.request, language, [ids[0] ?? '', ids[1] ?? ''])
        await page.reload()
        await card.getByLabel(text.language).selectOption(language)
        await card.getByRole('button', { name: text.copy.label }).click()
        await card.getByRole('button', { name: text.copy.confirm }).click()
        await expect
          .poll(async () =>
            (await landingLists(page.request)).lists
              .find((list) => list.language === second)
              ?.bots.map(({ botId }) => botId)
          )
          .toEqual(ids)
        await other.close()
      } finally {
        await setLandingList(page.request, language, [])
        await setLandingList(page.request, second, [])
      }
    })
  })
}
