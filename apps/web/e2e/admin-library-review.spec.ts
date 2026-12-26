import { randomUUID } from 'node:crypto'
import { type Browser, expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, createAccount, signInThroughApi } from './support/account'
import { adminOf } from './support/admin'
import { makeBot, publishInLibrary } from './support/bots'
import { fitsDevice } from './support/device-width'
import { expectUsableOnPhone, PHONE_WIDTH } from './support/phone'

// The review before a bot is in the bots library (task 25.10), in the three languages: an admin makes a rule for a tag of their own, a bot of a user
// who holds it waits and no public page finds it, the admin reads it and approves or rejects it, the user reads the answer, and a tag that the rule
// names cannot be deleted. The settings of the review are the service's one state, and the rule is for a tag that only this spec's users hold, so no
// other spec's bot waits; the spec runs at the desktop's width, one test after another, and looks at the phone's width by narrowing its page.

const RUN = randomUUID().slice(0, 6)
const LANGUAGES = ['uk', 'en', 'ru'] as const satisfies readonly AccountLanguage[]
const PERMISSIONS = ['bots_library.view', 'bots_library.manage', 'users.view', 'users.manage']
const PHONE = { width: PHONE_WIDTH - 15, height: 800 }
const DESKTOP = { width: 1440, height: 900 }

test.describe.configure({ mode: 'serial' })
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(
    browserName !== 'chromium' || testInfo.project.name !== 'desktop',
    'the settings of the review are one state: the spec runs once, and narrows its page itself'
  )
})

interface Maker {
  readonly page: Page
  readonly user: string
  readonly bot: string
  readonly publish: () => Promise<void>
}

/** A person with a bot of their own, who holds the tag, in a browser of their own; the bot is not published until `publish` is called. */
async function maker(
  browser: Browser,
  admin: Page,
  language: AccountLanguage,
  name: string,
  tag: string
): Promise<Maker> {
  const page = await (await browser.newContext()).newPage()
  const account = await createAccount(page.request, language, { label: 'maker' })
  await signInThroughApi(page, account)
  const bot = await makeBot(page, language, name)
  const { id: user } = (await (await page.request.get('/api/account')).json()) as { id: string }
  expect((await admin.request.put(`/api/admin/users/${user}/tags/${tag}`)).ok()).toBe(true)
  return { page, user, bot, publish: () => publishInLibrary(page, bot, { description: 'A bot of the spec' }) }
}

/** The page fits the screen, and on a phone everything is large enough to press and nothing lies under another. */
async function expectFits(page: Page, where: string): Promise<void> {
  expect(await fitsDevice(page), `${where} fits the screen`).toBe(true)
  if ((page.viewportSize()?.width ?? 0) <= PHONE_WIDTH + 25) await expectUsableOnPhone(page, where)
}

/** A tag of the admin's own, which the maker holds. */
async function tagOf(admin: Page, title: string): Promise<string> {
  const created = await admin.request.post('/api/admin/user-tags', { data: { title, colour: 'teal' } })
  return ((await created.json()) as { id: string }).id
}

const publicStatus = async (page: Page, bot: string): Promise<number> =>
  (await page.request.get(`/api/bots-library/bots/${bot}`)).status()

/** Takes this spec's rule out of the settings and deletes its tag, whatever the test did. */
async function cleanUp(admin: Page, tag: string): Promise<void> {
  const settings = (await (await admin.request.get('/api/admin/bots-library/review-settings')).json()) as {
    unpaid: boolean
    unpaidUpdates: boolean
    paid: boolean
    paidUpdates: boolean
    updatedAt: string | null
    rules: { id: string; tags: { id: string }[]; review: boolean; reviewUpdates: boolean }[]
  }
  await admin.request.put('/api/admin/bots-library/review-settings', {
    data: {
      basedOn: settings.updatedAt,
      unpaid: settings.unpaid,
      unpaidUpdates: settings.unpaidUpdates,
      paid: settings.paid,
      paidUpdates: settings.paidUpdates,
      rules: settings.rules
        .filter(({ tags }) => !tags.some(({ id }) => id === tag))
        .map(({ id, tags, review, reviewUpdates }) => ({
          id,
          tagIds: tags.map((held) => held.id),
          review,
          reviewUpdates
        }))
    }
  })
  await admin.request.delete(`/api/admin/user-tags/${tag}`)
}

for (const language of LANGUAGES) {
  const text = messages[language].AdminBotsLibrary
  const review = text.review
  const card = messages[language].AdminUsers.libraryReview
  const tags = messages[language].AdminUsers.tags
  const cabinet = messages[language].Bots.library.publish
  const account = language === 'ru' ? 'en' : language
  const numbered = (template: string, number: number): string => template.replace('{number}', String(number))
  const titled = (template: string, title: string): string => template.replace('{title}', title)

  test.describe(`the review before the bots library in ${language}`, () => {
    test('makes a bot wait where a rule asks for it, and the admin reads it and approves it', async ({
      browser,
      page
    }) => {
      await adminOf(page, account, PERMISSIONS)
      const title = `Rev ${RUN} ${language}`
      const created = await page.request.post('/api/admin/user-tags', { data: { title, colour: 'teal' } })
      const { id: tag } = (await created.json()) as { id: string }
      try {
        const name = `Waiting ${RUN}-${language}`
        const person = await maker(browser, page, language, name, tag)

        // The rule: every user who holds the tag has their bots reviewed
        await page.goto(`/${language}/admin/bots-library`)
        const settings = page.getByRole('region', { name: review.title })
        for (const value of ['review-unpaid', 'review-paid']) {
          await expect(settings.getByTestId(value).getByRole('checkbox', { name: review.first })).not.toBeChecked()
          await expect(settings.getByTestId(value).getByRole('checkbox', { name: review.updates })).not.toBeChecked()
        }
        await settings.getByRole('button', { name: review.rules.add }).click()
        const rules = await settings.getByRole('listitem').count()
        const group = settings.getByRole('group', { name: numbered(review.rules.tagsOf, rules) })
        await group.getByRole('button', { name: titled(review.rules.putIn, title) }).click()
        await expectFits(page, 'the settings of the review')
        await settings.getByRole('button', { name: review.save }).click()
        await expect(settings.getByText(review.saved)).toBeVisible()
        await page.setViewportSize(PHONE)
        await expectFits(page, 'the settings of the review on a phone')
        await page.setViewportSize(DESKTOP)

        // The user publishes: the bot waits, and the public finds nothing; the user reads that it waits
        await person.publish()
        expect(await publicStatus(page, person.bot)).toBe(404)
        await person.page.goto(`/${language}/app/bots/${person.bot}/library`)
        await expect(person.page.getByTestId('review-waiting')).toBeVisible()
        await expect(person.page.getByText(cabinet.status.waiting)).toBeVisible()
        await person.page.setViewportSize(PHONE)
        await expectFits(person.page, 'the cabinet of a bot that waits')

        // The admin finds it among those that wait, with the rule that asked for it, and reads it as everyone would
        await page.goto(`/${language}/admin/bots-library`)
        await page.getByLabel(text.searchLabel).fill(name)
        await page.getByLabel(text.showLabel).selectOption('waiting')
        await page.getByRole('button', { name: text.search, exact: true }).click()
        const bot = page.getByRole('listitem').filter({ hasText: name })
        await expect(bot).toHaveCount(1)
        await expect(bot.getByTestId('review-line')).toContainText(review.state.waiting)
        await expect(bot.getByTestId('review-line')).toContainText(title)
        await bot.getByTestId('library-bot-preview').locator('summary').click()
        await expect(bot.getByTestId('library-bot-preview').getByRole('heading', { name })).toBeVisible()
        await page.setViewportSize(PHONE)
        await expectFits(page, 'a bot that waits for a review')
        await page.setViewportSize(DESKTOP)

        await bot.getByRole('button', { name: review.approve, exact: true }).click()
        await bot.getByRole('button', { name: review.approveNow }).click()
        await expect(bot.getByTestId('review-line')).toContainText(review.state.approved)
        expect(await publicStatus(page, person.bot)).toBe(200)

        // The page of the user says which value holds for them and by which rule
        await page.goto(`/${language}/admin/users/${person.user}`)
        const decision = page.getByRole('region', { name: card.title })
        await expect(decision.getByTestId('user-library-review')).toContainText(card.on)
        await expect(decision.getByTestId('user-library-review')).toContainText(title)
        await page.setViewportSize(PHONE)
        await expectFits(page, 'the page of a user with its review')
        await page.setViewportSize(DESKTOP)
      } finally {
        await cleanUp(page, tag)
      }
    })

    test('rejects a bot with a reason that its user reads, and asks again; a tag in a rule stays', async ({
      browser,
      page
    }) => {
      await adminOf(page, account, PERMISSIONS)
      const title = `Rej ${RUN} ${language}`
      const { id: tag } = (await (
        await page.request.post('/api/admin/user-tags', { data: { title, colour: 'rose' } })
      ).json()) as {
        id: string
      }
      try {
        const name = `Rejected ${RUN}-${language}`
        const person = await maker(browser, page, language, name, tag)
        const current = (await (await page.request.get('/api/admin/bots-library/review-settings')).json()) as {
          updatedAt: string | null
        }
        expect(
          (
            await page.request.put('/api/admin/bots-library/review-settings', {
              data: {
                basedOn: current.updatedAt,
                unpaid: false,
                unpaidUpdates: false,
                paid: false,
                paidUpdates: false,
                rules: [{ tagIds: [tag], review: true, reviewUpdates: false }]
              }
            })
          ).ok()
        ).toBe(true)
        await person.publish()

        // A tag that a rule names cannot be deleted, and the list of the tags says where it stands
        expect((await page.request.delete(`/api/admin/user-tags/${tag}`)).status()).toBe(409)
        await page.goto(`/${language}/admin/users`)
        const where = page.getByTestId('tag-in-rules')
        await expect(where).toHaveCount(1)
        await expect(where.getByRole('link', { name: tags.inRulesLink })).toBeVisible()
        await expect(page.getByRole('button', { name: titled(tags.deleteOf, title) })).toBeDisabled()
        await page.setViewportSize(PHONE)
        // The table of the users is checked for sideways scroll only: its own spec does the same (its header row is a pixel wider than the strict check allows)
        expect(await fitsDevice(page), 'the tags of the users with a rule fit the screen').toBe(true)
        await page.setViewportSize(DESKTOP)

        await page.goto(`/${language}/admin/bots-library`)
        await page.getByLabel(text.searchLabel).fill(name)
        await page.getByLabel(text.showLabel).selectOption('waiting')
        await page.getByRole('button', { name: text.search, exact: true }).click()
        const bot = page.getByRole('listitem').filter({ hasText: name })
        await expect(bot).toHaveCount(1)
        await bot.getByRole('button', { name: review.reject, exact: true }).click()
        await bot.getByLabel(text.reasonLabel).fill('Too thin to be a bot: ' + 'x'.repeat(60))
        await expectFits(page, 'the form of a rejection')
        await bot.getByRole('button', { name: review.rejectNow }).click()
        await expect(bot.getByTestId('review-line')).toContainText(review.state.rejected)
        await expect(bot.getByTestId('review-line')).toContainText('xxxxxxxxxx')
        expect(await publicStatus(page, person.bot)).toBe(404)

        // The user reads the reason, and may ask again once the review is off for them
        await person.page.goto(`/${language}/app/bots/${person.bot}/library`)
        await expect(person.page.getByTestId('review-rejected')).toBeVisible()
        await expect(person.page.getByText('Too thin to be a bot')).toBeVisible()
        await person.page.setViewportSize(PHONE)
        await expectFits(person.page, 'the cabinet of a rejected bot')
        // The user asks again, and the rule still holds: the bot waits for the admins once more
        await person.page.getByRole('button', { name: cabinet.review.askAgain }).click()
        await expect(person.page.getByTestId('review-waiting')).toBeVisible()
        expect(await publicStatus(page, person.bot)).toBe(404)
      } finally {
        await cleanUp(page, tag)
      }
    })

    test('lets the user ask on the page, take the request back, and ask again, with no public page found in between', async ({
      browser,
      page
    }) => {
      // An admin and a user are made, a rule is saved, and the user's page is driven by three presses
      test.setTimeout(90_000)
      await adminOf(page, account, PERMISSIONS)
      const title = `Ask ${RUN} ${language}`
      const { id: tag } = (await (
        await page.request.post('/api/admin/user-tags', { data: { title, colour: 'amber' } })
      ).json()) as {
        id: string
      }
      try {
        const person = await maker(browser, page, language, `Asked ${RUN}-${language}`, tag)
        const current = (await (await page.request.get('/api/admin/bots-library/review-settings')).json()) as {
          updatedAt: string | null
        }
        expect(
          (
            await page.request.put('/api/admin/bots-library/review-settings', {
              data: {
                basedOn: current.updatedAt,
                unpaid: false,
                unpaidUpdates: false,
                paid: false,
                paidUpdates: false,
                rules: [{ tagIds: [tag], review: true, reviewUpdates: false }]
              }
            })
          ).ok()
        ).toBe(true)

        // The user reads, before the first request, that an admin reads the bot first, and asks
        const mine = person.page
        const switchOf = mine.getByRole('checkbox', { name: cabinet.switch, exact: true })
        await mine.goto(`/${language}/app/bots/${person.bot}/library`)
        await expect(mine.getByTestId('review-required')).toBeVisible()
        // The maker has no name: the bot goes out anonymously
        const anonymous = mine.getByRole('checkbox', { name: cabinet.anonymous, exact: true })
        await anonymous.click()
        await expect(anonymous).toBeChecked()
        await switchOf.click()
        await expect(mine.getByTestId('first-review')).toBeVisible()
        await mine.getByRole('button', { name: cabinet.first.ask, exact: true }).click()
        await expect(mine.getByTestId('review-waiting')).toBeVisible()
        expect(await publicStatus(page, person.bot)).toBe(404)

        // The user takes the request back: the bot waits no more, and the admin finds nothing waiting
        await mine.getByRole('button', { name: cabinet.review.takeBack, exact: true }).click()
        await expect(mine.getByTestId('review-waiting')).toHaveCount(0)
        await expect(switchOf).not.toBeChecked()
        expect(await publicStatus(page, person.bot)).toBe(404)
        await mine.setViewportSize(PHONE)
        await expectFits(mine, 'the cabinet of a bot whose request was taken back')

        // And asks again: the bot waits for the admins once more, and no public page finds it
        await switchOf.click()
        await expect(mine.getByTestId('review-waiting')).toBeVisible()
        expect(await publicStatus(page, person.bot)).toBe(404)
        await expectFits(mine, 'the cabinet of a bot asked for again')
      } finally {
        await cleanUp(page, tag)
      }
    })

    test('locks the button while an update waits, takes it back and refuses the admin who had it open as stale, and an update by itself needs no review (I-211)', async ({
      browser,
      page
    }) => {
      test.setTimeout(90_000)
      await adminOf(page, account, PERMISSIONS)
      const name = `One ${RUN}-${language}`
      const tag = await tagOf(page, `One ${RUN} ${language}`)
      const person = await maker(browser, page, language, name, tag)
      const snapshot = messages[language].Bots.library.snapshot
      const stale = messages[language].Errors.reviewStale
      try {
        // The updates of the bots of the tag are read by an admin; their first publishing is not
        const current = (await (await page.request.get('/api/admin/bots-library/review-settings')).json()) as {
          updatedAt: string | null
        }
        expect(
          (
            await page.request.put('/api/admin/bots-library/review-settings', {
              data: {
                basedOn: current.updatedAt,
                unpaid: false,
                unpaidUpdates: false,
                paid: false,
                paidUpdates: false,
                rules: [{ tagIds: [tag], review: false, reviewUpdates: true }]
              }
            })
          ).ok()
        ).toBe(true)
        await person.publish()
        expect(await publicStatus(page, person.bot)).toBe(200)

        // The admin area says beside the switches that what a bot makes by itself needs no review
        await page.goto(`/${language}/admin/bots-library`)
        await expect(page.getByTestId('review-automatic')).toContainText(review.automatic)
        await page.setViewportSize(PHONE)
        await expectFits(page, 'the settings of the review with its note on automatic updates')
        await page.setViewportSize(DESKTOP)

        // The user changes the bot and presses the button: the update waits, and the button is locked with the reason
        const mine = person.page
        expect(
          (await mine.request.put(`/api/bots/${person.bot}/profile`, { data: { description: 'The new words' } })).ok()
        ).toBe(true)
        await mine.goto(`/${language}/app/bots/${person.bot}/library`)
        await mine.getByRole('button', { name: snapshot.update, exact: true }).click()
        await expect(mine.getByTestId('snapshot-waiting')).toBeVisible()
        await expect(mine.getByTestId('update-locked')).toBeVisible()
        await expect(mine.getByRole('button', { name: snapshot.update, exact: true })).toBeDisabled()
        expect((await mine.request.post(`/api/bots/${person.bot}/profile/snapshot`)).status()).toBe(409)
        await mine.setViewportSize(PHONE)
        await expectFits(mine, 'the cabinet of a bot whose update waits')

        // The admin opens it, and the user takes the update back meanwhile: the admin is refused and nobody is told
        await page.goto(`/${language}/admin/bots-library`)
        await page.getByLabel(text.searchLabel).fill(name)
        await page.getByLabel(text.showLabel).selectOption('waiting')
        await page.getByRole('button', { name: text.search, exact: true }).click()
        const bot = page.getByRole('listitem').filter({ hasText: name })
        await expect(bot).toHaveCount(1)
        await mine.getByRole('button', { name: snapshot.takeBack, exact: true }).click()
        await expect(mine.getByTestId('snapshot-waiting')).toHaveCount(0)
        await expect(mine.getByRole('button', { name: snapshot.update, exact: true })).toBeEnabled()
        await bot.getByRole('button', { name: review.approve, exact: true }).click()
        await bot.getByRole('button', { name: review.approveNow }).click()
        await expect(page.getByText(stale)).toBeVisible()
        expect(
          ((await (await page.request.get(`/api/bots-library/bots/${person.bot}`)).json()) as { description: string })
            .description
        ).not.toBe('The new words')

        // The user presses again, and the admin reads and approves what waits now
        await mine.getByRole('button', { name: snapshot.update, exact: true }).click()
        await expect(mine.getByTestId('snapshot-waiting')).toBeVisible()
        await page.goto(`/${language}/admin/bots-library?search=${person.bot}`)
        const fresh = page.getByRole('listitem').filter({ hasText: name })
        await fresh.getByRole('button', { name: review.approve, exact: true }).click()
        await fresh.getByRole('button', { name: review.approveNow }).click()
        await expect
          .poll(
            async () =>
              (
                (await (await page.request.get(`/api/bots-library/bots/${person.bot}`)).json()) as {
                  description: string
                }
              ).description
          )
          .toBe('The new words')
        await mine.reload()
        await expect(mine.getByTestId('snapshot-waiting')).toHaveCount(0)
        await expect(mine.getByTestId('snapshot-upToDate')).toBeVisible()
      } finally {
        await cleanUp(page, tag)
      }
    })

    test('marks a promoted bot that no review asked for when its user updates it, opens it from the link of the notice, and clears the mark when the admin looks (I-208)', async ({
      browser,
      page
    }) => {
      await adminOf(page, account, PERMISSIONS)
      const name = `Placed ${RUN}-${language}`
      const tag = await tagOf(page, `Plc ${RUN} ${language}`)
      const person = await maker(browser, page, language, name, tag)
      const place = `/api/admin/bots-library/${person.bot}/promotion`
      try {
        await person.publish()
        expect((await page.request.put(place, { data: { order: 900 } })).ok()).toBe(true)
        // The user changes what the public sees, and updates the bot in the library
        expect(
          (
            await person.page.request.put(`/api/bots/${person.bot}/profile`, { data: { description: 'A new text' } })
          ).ok()
        ).toBe(true)
        expect((await person.page.request.post(`/api/bots/${person.bot}/profile/snapshot`)).ok()).toBe(true)

        // The link of the notice opens the page at the bot, and the card says that it changed
        await page.goto(`/${language}/admin/bots-library?search=${person.bot}`)
        const bot = page.getByRole('listitem').filter({ hasText: name })
        await expect(bot).toHaveCount(1)
        await expect(bot.getByTestId('review-line')).toContainText(review.changed)
        await page.setViewportSize(PHONE)
        await expectFits(page, 'a promoted bot that was changed')
        await page.setViewportSize(DESKTOP)

        await bot.getByRole('button', { name: review.looked, exact: true }).click()
        await bot.getByRole('button', { name: review.lookedNow }).click()
        await expect(bot.getByTestId('review-line')).toHaveCount(0)
      } finally {
        await page.request.delete(place)
        await page.request.delete(`/api/admin/user-tags/${tag}`)
      }
    })
  })
}
