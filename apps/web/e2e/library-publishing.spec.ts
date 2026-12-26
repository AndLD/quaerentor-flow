import { randomUUID } from 'node:crypto'
import { type APIRequestContext, type Browser, expect, type Locator, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, createAccount, signInThroughApi } from './support/account'
import { adminOf } from './support/admin'
import { makeBot, publishInLibrary } from './support/bots'
import { fitsDevice } from './support/device-width'
import { expectUsableOnPhone, PHONE_WIDTH } from './support/phone'
import { pngOf } from './support/png'
import { ADMIN_URL } from './support/ports'

// The page "Bots library" of a bot in the cabinet, driven by its buttons alone (I-195): the profile with its tags, description, colour and pictures, the
// first publishing with what the user reads before it, the preview, taking the bot out and publishing it again, and the switch that an admin's block
// closes. Each step is checked by what a visitor with no account reads, from the API's open routes, which hold whatever the visibility of the website's
// pages is. What a save does not change until "Update in the library" (I-199) is in `library-snapshot.spec.ts`, and the review before the library in
// `admin-library-review.spec.ts`. The page is found by its roles and test ids, not by its sentences, which change. A bot and its words are the spec's own,
// so that no other spec's bot is read. At the desktop's width and at the phone's, in the three languages.

const RUN = randomUUID().slice(0, 6)
const LANGUAGES = ['uk', 'en', 'ru'] as const satisfies readonly AccountLanguage[]
const PICTURE = { name: 'picture.png', mimeType: 'image/png', buffer: pngOf(120, 60, [200, 80, 40]) }
const ANOTHER = { name: 'another.png', mimeType: 'image/png', buffer: pngOf(90, 90, [20, 90, 200]) }
const NOT_A_PICTURE = { name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') }

interface PublicBot {
  name: string
  tags: string[]
  description: string
  image: string | null
  coverImage: string | null
  coverColor: string | null
  author: { name: string } | null
}

/** The page fits the screen, and on a phone everything is large enough to press and nothing lies under another. */
async function expectFits(page: Page, where: string): Promise<void> {
  expect(await fitsDevice(page), `${where} fits the screen`).toBe(true)
  if ((page.viewportSize()?.width ?? 0) <= PHONE_WIDTH + 25) await expectUsableOnPhone(page, where)
}

/** A visitor with no account: a browser context of its own, which holds no cookie. */
async function visitor(browser: Browser): Promise<APIRequestContext> {
  return (await browser.newContext()).request
}

const publicStatus = async (guest: APIRequestContext, id: string): Promise<number> =>
  (await guest.get(`/api/bots-library/bots/${id}`)).status()

const publicBot = async (guest: APIRequestContext, id: string): Promise<PublicBot> => {
  const answer = await guest.get(`/api/bots-library/bots/${id}`)
  expect(answer.status(), 'the bot is public').toBe(200)
  return (await answer.json()) as PublicBot
}

/** The visitor opens a picture by its path: the bytes of a picture, or none. */
const pictureStatus = async (guest: APIRequestContext, path: string): Promise<{ status: number; type: string }> => {
  const answer = await guest.get(path)
  return { status: answer.status(), type: answer.headers()['content-type'] ?? '' }
}

/** A person with a bot of their own, signed in, with a name unless the spec says they have none. */
async function person(
  page: Page,
  language: AccountLanguage,
  { name = 'Ada Lovelace' }: { name?: string | null } = {}
): Promise<{ bot: string; botName: string }> {
  const account = await createAccount(page.request, language, { label: 'publishing' })
  await signInThroughApi(page, account)
  if (name !== null) expect((await page.request.patch('/api/account', { data: { name } })).ok()).toBe(true)
  const botName = `Publishing ${RUN} ${language}`
  return { bot: await makeBot(page, language, botName), botName }
}

for (const language of LANGUAGES) {
  const text = messages[language].Bots.library
  const publish = text.publish
  const profile = text.profile
  const images = text.images
  const snapshot = text.snapshot
  const tagsText = messages[language].Bots.library.tags
  const setup = messages[language].Bots.setup
  const account = language === 'ru' ? 'en' : language

  const open = async (page: Page, id: string): Promise<void> => {
    await page.goto(`/${language}/app/bots/${id}/library`)
    await expect(page.getByRole('checkbox', { name: publish.switch, exact: true })).toBeVisible()
  }
  /** A colour of the cover is chosen by its swatch, the label of the radio that is read by the screen only. */
  const colour = async (page: Page, name: string): Promise<void> => {
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name, exact: true }) })
      .click()
  }
  const switchOf = (page: Page): Locator => page.getByRole('checkbox', { name: publish.switch, exact: true })
  const update = async (page: Page): Promise<void> => {
    await page.getByRole('button', { name: snapshot.update, exact: true }).click()
    await expect(page.getByTestId('snapshot-upToDate')).toBeVisible()
  }
  /** The first publishing, as the user does it: the switch, the reading, the button. */
  const publishFirst = async (page: Page): Promise<void> => {
    await switchOf(page).click()
    await page.getByTestId('first-publishing').getByRole('button', { name: publish.first.publish, exact: true }).click()
    await expect(switchOf(page)).toBeChecked()
    await expect(page.getByTestId('snapshot-made')).toBeVisible()
  }

  test.describe(`publishing a bot by the page in ${language}`, () => {
    test('fills in the profile and the pictures, and the visitor reads each only after the update', async ({
      browser,
      page
    }) => {
      const { bot } = await person(page, language)
      const guest = await visitor(browser)
      await open(page, bot)
      await publishFirst(page)
      expect(await publicBot(guest, bot)).toMatchObject({ tags: [], description: '', image: null, coverImage: null })

      // The tags are part of the bot's settings, saved by the button of their own
      await page.getByLabel(tagsText.label, { exact: true }).fill('energy')
      await page.getByLabel(tagsText.label, { exact: true }).press('Enter')
      await page.getByRole('button', { name: setup.save, exact: true }).click()
      await expect(page.getByText(setup.saved, { exact: true })).toBeVisible()
      await page.getByLabel(profile.description, { exact: true }).fill(`The words of ${RUN}`)
      await page.getByRole('button', { name: profile.save, exact: true }).click()
      await expect(page.getByText(text.saved, { exact: true })).toBeVisible()
      await colour(page, profile.color.teal)
      await expect(page.getByRole('radio', { name: profile.color.teal, exact: true })).toBeChecked()
      expect(await publicBot(guest, bot)).toMatchObject({ tags: [], description: '', coverColor: null })
      await expect(page.getByTestId('snapshot-differs')).toBeVisible()
      await expectFits(page, 'the page of the library with a profile to update')

      await update(page)
      expect(await publicBot(guest, bot)).toMatchObject({
        tags: ['energy'],
        description: `The words of ${RUN}`,
        coverColor: 'teal',
        image: null,
        coverImage: null
      })

      // The pictures: a file that is no picture is refused, and nothing of it is kept
      const image = page.getByTestId('image-field')
      const cover = page.getByTestId('cover-field')
      await image.locator('input[type=file]').setInputFiles(NOT_A_PICTURE)
      await expect(image.getByRole('alert')).toBeVisible()
      await expect(image.locator('img')).toHaveCount(0)
      await expect(page.getByTestId('snapshot-upToDate')).toBeVisible()
      expect(await publicBot(guest, bot)).toMatchObject({ image: null })

      // An image and a cover are chosen; the cover takes the place of the colour; the visitor reads none of it before the update
      await image.locator('input[type=file]').setInputFiles(PICTURE)
      await expect(image.locator('img')).toBeVisible()
      await cover.locator('input[type=file]').setInputFiles(PICTURE)
      await expect(cover.locator('img')).toBeVisible()
      await expect(image.getByRole('alert')).toHaveCount(0)
      expect(await publicBot(guest, bot)).toMatchObject({ image: null, coverImage: null, coverColor: 'teal' })
      await expect(page.getByTestId('snapshot-differs')).toBeVisible()
      await expectFits(page, 'the page of the library with the pictures')
      await update(page)
      const first = await publicBot(guest, bot)
      expect(first.coverColor).toBeNull()
      expect(first.image).toMatch(/^\/api\/files\//)
      expect(first.coverImage).toMatch(/^\/api\/files\//)
      const served = await pictureStatus(guest, first.image ?? '')
      expect(served.status).toBe(200)
      expect(served.type).toMatch(/^image\//)
      expect(await pictureStatus(guest, first.coverImage ?? '')).toMatchObject({ status: 200 })

      // The image is replaced, the cover is taken away: the visitor reads the new image, and no cover
      await image.locator('input[type=file]').setInputFiles(ANOTHER)
      await expect(image.locator('img')).toHaveAttribute('src', new RegExp(`^(?!${first.image ?? ''}$)`))
      await cover.getByRole('button', { name: images.remove, exact: true }).click()
      await expect(cover.locator('img')).toHaveCount(0)
      await update(page)
      const second = await publicBot(guest, bot)
      expect(second.image).toMatch(/^\/api\/files\//)
      expect(second.image).not.toBe(first.image)
      expect(second.coverImage).toBeNull()
      expect(await pictureStatus(guest, second.image ?? '')).toMatchObject({ status: 200 })

      // The image is taken away too
      await image.getByRole('button', { name: images.remove, exact: true }).click()
      await expect(image.locator('img')).toHaveCount(0)
      await update(page)
      expect(await publicBot(guest, bot)).toMatchObject({ image: null, coverImage: null })
      await expectFits(page, 'the page of the library with no pictures')
    })

    test('shows the preview as the saved settings and the profile will look, before and after a save', async ({
      page
    }) => {
      const { bot, botName } = await person(page, language)
      await open(page, bot)
      const card = page.getByTestId('preview-card')
      await expect(card).toContainText(botName)
      await expect(page.getByRole('status').filter({ hasText: text.preview.notSeen })).toBeVisible()

      // A description that is typed and not saved is not in the preview; the saved one is, with no press of the preview itself
      const words = `Preview words ${RUN}`
      await page.getByLabel(profile.description, { exact: true }).fill(words)
      await expect(card).not.toContainText(words)
      await page.getByRole('button', { name: profile.save, exact: true }).click()
      await expect(card).toContainText(words)
      await colour(page, profile.color.indigo)
      await expect(page.getByRole('radio', { name: profile.color.indigo, exact: true })).toBeChecked()
      await page.getByTestId('preview-page').locator('summary').first().click()
      await expect(page.getByTestId('preview-page').getByRole('heading', { name: botName })).toBeVisible()
      await expect(page.getByTestId('preview-page')).toContainText(words)
      await expectFits(page, 'the page of the library with its preview')

      // The link to the library comes with the publishing
      await expect(page.getByRole('link', { name: text.preview.link })).toHaveCount(0)
      await publishFirst(page)
      await expect(page.getByRole('link', { name: text.preview.link })).toBeVisible()
    })

    test('asks before the first publishing, with the author named or not, and publishes nothing until the user agrees', async ({
      browser,
      page
    }) => {
      const { bot } = await person(page, language, { name: 'Ada Lovelace' })
      const guest = await visitor(browser)
      await open(page, bot)

      await switchOf(page).click()
      const reading = page.getByTestId('first-publishing')
      await expect(reading).toBeVisible()
      // What everyone will see and what no one will: two lists, and the author as the profile names them
      await expect(reading.getByRole('list')).toHaveCount(2)
      await expect(reading.getByTestId('first-author')).toContainText('Ada Lovelace')
      await expectFits(page, 'the first publishing with a named author')
      // Nothing is public while the user reads, and nothing after they decline
      expect(await publicStatus(guest, bot)).toBe(404)
      await reading.getByRole('button', { name: publish.first.cancel, exact: true }).click()
      await expect(reading).toHaveCount(0)
      await expect(switchOf(page)).not.toBeChecked()
      expect(await publicStatus(guest, bot)).toBe(404)

      // The user publishes anonymously: the reading says no one is named, and the visitor reads no author
      await page.getByRole('checkbox', { name: publish.anonymous, exact: true }).click()
      await switchOf(page).click()
      await expect(reading).toBeVisible()
      await expect(reading.getByTestId('first-author')).toBeVisible()
      await expect(reading).not.toContainText('Ada Lovelace')
      await reading.getByRole('button', { name: publish.first.publish, exact: true }).click()
      await expect(page.getByText(publish.status.public, { exact: true })).toBeVisible()
      expect((await publicBot(guest, bot)).author).toBeNull()

      // Naming the author again is a change of the page that reaches the visitor at once: the author is not in the snapshot
      await page.getByRole('checkbox', { name: publish.anonymous, exact: true }).click()
      await expect(page.getByRole('checkbox', { name: publish.anonymous, exact: true })).not.toBeChecked()
      await expect.poll(async () => (await publicBot(guest, bot)).author?.name).toBe('Ada Lovelace')
      await expectFits(page, 'the page of the library of a bot with a named author')
    })

    test('holds the first publishing of a user with no name until they publish anonymously or set a name', async ({
      browser,
      page
    }) => {
      const { bot } = await person(page, language, { name: null })
      const guest = await visitor(browser)
      await open(page, bot)

      await switchOf(page).click()
      const reading = page.getByTestId('first-publishing')
      const press = reading.getByRole('button', { name: publish.first.publish, exact: true })
      // The page says why, with the way to the settings; the button waits
      await expect(page.getByRole('link', { name: publish.toSettings, exact: true })).toHaveAttribute(
        'href',
        `/${language}/app/settings`
      )
      await expect(press).toBeDisabled()
      // Nothing is said of an author who is not there yet, neither by name nor as anonymous
      await expect(reading.getByTestId('first-author')).toHaveCount(0)
      await expectFits(page, 'the first publishing of a user with no name')
      expect(await publicStatus(guest, bot)).toBe(404)

      await page.getByRole('checkbox', { name: publish.anonymous, exact: true }).click()
      await expect(press).toBeEnabled()
      await expect(reading.getByTestId('first-author')).toBeVisible()
      await press.click()
      await expect(switchOf(page)).toBeChecked()
      expect((await publicBot(guest, bot)).author).toBeNull()
    })

    test('takes the bot out and publishes it again, with what was saved in between', async ({ browser, page }) => {
      const { bot, botName } = await person(page, language)
      const guest = await visitor(browser)
      await open(page, bot)
      await publishFirst(page)
      expect(await publicStatus(guest, bot)).toBe(200)

      // Out: no visitor finds it, and the page says so; what the user wrote stays with the bot
      await switchOf(page).click()
      await expect(page.getByText(publish.status.off, { exact: true })).toBeVisible()
      await expect(page.getByTestId('snapshot-made')).toHaveCount(0)
      expect(await publicStatus(guest, bot)).toBe(404)
      const words = `Back again ${RUN}`
      await page.getByLabel(profile.description, { exact: true }).fill(words)
      await page.getByRole('button', { name: profile.save, exact: true }).click()
      await expect(page.getByTestId('preview-card')).toContainText(words)
      expect(await publicStatus(guest, bot)).toBe(404)
      await expectFits(page, 'the page of a bot taken out of the library')

      // Back in: no second reading, and the visitor reads the bot as it is saved now
      await switchOf(page).click()
      await expect(page.getByTestId('first-publishing')).toHaveCount(0)
      await expect(page.getByText(publish.status.public, { exact: true })).toBeVisible()
      expect(await publicBot(guest, bot)).toMatchObject({ name: botName, description: words })
      await expect(page.getByTestId('snapshot-upToDate')).toBeVisible()
      await expectFits(page, 'the page of a bot published again')
    })

    test('keeps the switch off while an admin blocks the bot, says why, and gives it back with the block ended', async ({
      browser,
      page
    }) => {
      const { bot } = await person(page, language)
      const guest = await visitor(browser)
      await open(page, bot)
      await publishFirst(page)

      const context = await browser.newContext()
      const admin = await context.newPage()
      await adminOf(admin, account, ['bots_library.view', 'bots_library.manage'])
      const reason = `Blocked for the spec ${RUN}`
      const blocked = await admin.request.put(`/api/admin/bots-library/${bot}/block`, { data: { reason } })
      expect(blocked.ok()).toBe(true)

      // The visitor finds nothing; the user reads the reason, and may take the bot out but not put it in again
      expect(await publicStatus(guest, bot)).toBe(404)
      await open(page, bot)
      await expect(page.getByRole('alert').filter({ hasText: reason })).toBeVisible()
      await expect(switchOf(page)).toBeChecked()
      await expectFits(page, 'the page of a blocked bot')
      await switchOf(page).click()
      await expect(switchOf(page)).not.toBeChecked()
      await expect(switchOf(page)).toBeDisabled()
      await expect(page.getByRole('alert').filter({ hasText: reason })).toBeVisible()
      await expectFits(page, 'the page of a blocked bot that was taken out')

      // The block ends: the switch works, and the bot is public again
      expect((await admin.request.delete(`/api/admin/bots-library/${bot}/block`)).ok()).toBe(true)
      await open(page, bot)
      await expect(switchOf(page)).toBeEnabled()
      await expect(page.getByRole('alert').filter({ hasText: reason })).toHaveCount(0)
      await switchOf(page).click()
      await expect(page.getByText(publish.status.public, { exact: true })).toBeVisible()
      expect(await publicStatus(guest, bot)).toBe(200)
      await context.close()
    })
  })
}

// A source that no admin approved is public and copied all the same, and only the mark of the bot makes one private (I-201): the author adds a feed that
// waits for the review and one that they keep private, publishes the bot, and a person who copies it, and keeps the same feed private on a bot of their
// own, gets the waiting one, not private, and not the other. A visitor reads the same from the open route.
test.describe('a source that no admin approved, on the page and in the copy (I-201)', () => {
  test('is shown and copied, not private in the copy though the copier keeps it private elsewhere, and the one marked private is neither', async ({
    browser
  }) => {
    const waiting = `https://waiting-${RUN}.example/rss`
    const hidden = `https://hidden-${RUN}.example/rss`
    const maker = await (await browser.newContext()).newPage()
    const account = await createAccount(maker.request, 'en', { label: 'maker' })
    await signInThroughApi(maker, account)
    const bot = await makeBot(maker, 'en', `Unapproved ${RUN}`)
    for (const [address, name, isPrivate] of [
      [waiting, `Waiting ${RUN}`, false],
      [hidden, `Hidden ${RUN}`, true]
    ] as const) {
      const added = await maker.request.post(`/api/bots/${bot}/sources`, {
        data: { kind: 'feed', address, name, private: isPrivate }
      })
      expect(added.ok(), `the source ${name} is added`).toBe(true)
    }
    await publishInLibrary(maker, bot)
    const guest = await visitor(browser)

    // The page: the waiting feed by its address, never the name that its author typed, and nothing of the private one
    const page = await guest.get(`/api/bots-library/bots/${bot}`)
    expect(page.status()).toBe(200)
    const read = await page.text()
    expect(read).toContain(waiting)
    expect(read).not.toContain(`Waiting ${RUN}`)
    for (const word of [hidden, `Hidden ${RUN}`]) expect(read).not.toContain(word)

    // A person who keeps the same feed private on a bot of their own copies the bot
    const copierPage = await (await browser.newContext()).newPage()
    const copier = await createAccount(copierPage.request, 'en', { label: 'copier' })
    await signInThroughApi(copierPage, copier)
    // The plan has room for one bot, and the copier has two
    expect((await copierPage.request.post(`${ADMIN_URL}/?raiseBotsOf=${encodeURIComponent(copier.email)}`)).ok()).toBe(
      true
    )
    const own = await makeBot(copierPage, 'en', `Own ${RUN}`)
    const kept = await copierPage.request.post(`/api/bots/${own}/sources`, {
      data: { kind: 'feed', address: waiting, name: `Mine ${RUN}`, private: true }
    })
    expect(kept.ok()).toBe(true)
    const copied = await copierPage.request.post(`/api/bots-library/bots/${bot}/copy`, { data: {} })
    expect(copied.ok(), 'the copy is made').toBe(true)
    const { botId } = (await copied.json()) as { botId: string }

    const sources = (await (await copierPage.request.get(`/api/bots/${botId}/sources`)).json()) as {
      sources: { address: string; private: boolean }[]
    }
    expect(sources.sources).toEqual([expect.objectContaining({ address: waiting, private: false })])
    expect(JSON.stringify(sources)).not.toContain(hidden)
    // Their own bot keeps it private
    const mine = (await (await copierPage.request.get(`/api/bots/${own}/sources`)).json()) as {
      sources: { address: string; private: boolean }[]
    }
    expect(mine.sources).toEqual([expect.objectContaining({ address: waiting, private: true })])
  })
})
