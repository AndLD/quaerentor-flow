import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { adminOf } from './support/admin'
import { makePublishingBot, noOverflow, sentBy } from './support/bots'
import { chatsSentTo, joinChat, seedReader } from './support/readers'

// "Post a test here" of the digest in its test mode reaches the bot's readers too (I-238), and says before the press how many people get it. The run is
// the real one: the post is written, and the service's Telegram bot, a stub, is asked for each chat.

const LINE = { uk: 'Піде вам і 2 читачам', en: 'Goes to you and 2 readers' } as const
const POSTED = {
  uk: 'Тестовий допис іде вам і 2 читачам.',
  en: 'A test post is on its way to you and 2 readers.'
} as const

/** `TEST_POST_PICTURES=1` keeps a picture of the card under `test-results/test-post-pictures`, for the eye: nothing of it is committed. */
async function shoot(page: Page, language: string, name: string): Promise<void> {
  if (process.env['TEST_POST_PICTURES'] === undefined) return
  const folder = join(__dirname, '..', 'test-results', 'test-post-pictures')
  mkdirSync(folder, { recursive: true })
  await page.screenshot({
    path: join(folder, `${name}-${language}-${String(page.viewportSize()?.width ?? 0)}.png`),
    fullPage: true
  })
}

for (const language of ['uk', 'en'] as const) {
  const mode = messages[language].Bots.channels.mode
  const digest = messages[language].Bots.channels.digest

  test(`the test post of the digest reaches the owner's chat and the readers, and is told before the press (${language})`, async ({
    page
  }) => {
    test.slow()
    const admin = await adminOf(page, language, ['readers.view', 'readers.manage'])
    const own = await joinChat(page, admin.email, 'Own chat')
    const { id, token } = await makePublishingBot(page, language)
    const readers = [
      await seedReader(page, { nickname: `ra${own.slice(-5)}`, name: 'First Reader' }),
      await seedReader(page, { nickname: `rb${own.slice(-5)}`, name: 'Second Reader' })
    ]
    for (const reader of readers)
      expect((await page.request.put(`/api/admin/readers/${reader}/bots/${id}`)).ok()).toBe(true)
    // A reader who stopped is no one to get it: the line counts two
    const stopped = await seedReader(page, { nickname: `rc${own.slice(-5)}`, name: 'Stopped Reader', state: 'stopped' })
    expect((await page.request.put(`/api/admin/readers/${stopped}/bots/${id}`)).status()).toBeLessThan(500)

    await page.goto(`/${language}/app/bots/${id}/channels`)
    const card = page.getByRole('region', { name: digest.title })
    // Live is what the digest is switched on as; then the card's own test mode
    await card.getByRole('button', { name: digest.switchOn }).click()
    await expect(card.getByRole('radio', { name: mode.live, checked: true })).toBeVisible()
    // No line while the digest is not a test: the card says what it said
    await expect(card.getByText(LINE[language])).toHaveCount(0)
    await card.getByRole('radio', { name: mode.test }).click()
    await expect(card.getByRole('radio', { name: mode.test, checked: true })).toBeVisible()

    // Told before the press, a number and no one's name
    await expect(card.getByText(LINE[language])).toBeVisible()
    await expect(card.getByText('First Reader')).toHaveCount(0)
    await noOverflow(page)
    await shoot(page, language, 'line')

    // The press asks nothing: the post goes to the owner's chat and to each reader, and to no channel of the bot
    await card.getByRole('button', { name: mode.post }).click()
    await expect(card.getByText(POSTED[language])).toBeVisible()
    await shoot(page, language, 'posted')
    await expect
      .poll(async () => (await chatsSentTo(page)).filter((chat) => [own, ...readers].includes(chat)).sort(), {
        timeout: 60_000
      })
      .toEqual([own, ...readers].sort())
    expect(await sentBy(page, token)).toEqual([])
    await expect
      .poll(
        async () =>
          ((await (await page.request.get(`/api/bots/${id}/runs`)).json()) as { runs: { state: string }[] }).runs[0]
            ?.state,
        { timeout: 30_000 }
      )
      .toBe('published')
    // Nobody got it twice, and the stopped reader got nothing
    const sent = (await chatsSentTo(page)).filter((chat) => [own, ...readers, stopped].includes(chat))
    expect(sent.sort()).toEqual([own, ...readers].sort())
  })

  test(`a user with no reader sees the card as it was (${language})`, async ({ page }) => {
    const admin = await adminOf(page, language, ['readers.view', 'readers.manage'])
    await joinChat(page, admin.email, 'Own chat')
    const { id } = await makePublishingBot(page, language)
    await page.goto(`/${language}/app/bots/${id}/channels`)
    const card = page.getByRole('region', { name: digest.title })
    await card.getByRole('button', { name: digest.switchOn }).click()
    await card.getByRole('radio', { name: mode.test }).click()
    await expect(card.getByRole('radio', { name: mode.test, checked: true })).toBeVisible()
    await expect(card.getByText(mode.testHint)).toBeVisible()
    await expect(card.getByText(LINE[language].slice(0, 6))).toHaveCount(0)
    await noOverflow(page)
  })
}
