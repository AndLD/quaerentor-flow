import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makePublishingBot, noOverflow, sentBy } from './support/bots'

const WORDS = {
  uk: {
    channels: 'Канали публікації',
    channel: 'Адреса каналу',
    token: 'Токен бота',
    open: 'Додати канал',
    add: 'Перевірити й додати',
    live: 'Робочий',
    test: 'Тестовий',
    off: 'Вимкнений',
    post: 'Надіслати сюди тестовий допис',
    posted: 'Тестовий допис іде до @test_channel.',
    run: 'Запустити зараз',
    lastLive: /останній робочий канал/,
    yes: 'Так, перемкнути',
    title: 'Нова електростанція запрацювала'
  },
  en: {
    channels: 'Publishing channels',
    channel: 'Channel address',
    token: 'Bot token',
    open: 'Add a channel',
    add: 'Check and add',
    live: 'Live',
    test: 'Test',
    off: 'Off',
    post: 'Post a test here',
    posted: 'A test post is on its way to @test_channel.',
    run: 'Run now',
    lastLive: /last live channel/,
    yes: 'Yes, switch it',
    title: 'A new power station has started working'
  }
} as const

/** A token of the stub of Telegram, which takes any: one of its own for each test, since the stub keeps what each token sent. */
const tokenOfTest = (): string => `${String(Math.floor(Math.random() * 1e9) + 1e9)}:${'t'.repeat(35)}`

for (const language of ['uk', 'en'] as const) {
  const text = WORDS[language]

  test(`a test channel stands beside the live one and takes nothing from it (${language})`, async ({ page }) => {
    test.slow()
    await signedInAccount(page, language)
    const { id, token: liveToken } = await makePublishingBot(page, language)
    const TEST_TOKEN = tokenOfTest()
    await page.goto(`/${language}/app/bots/${id}`)
    await page.getByRole('link', { name: text.channels }).click()
    await page.getByRole('button', { name: text.open }).click()
    await page.getByLabel(text.channel).fill('@test_channel')
    await page.getByLabel(text.token).fill(TEST_TOKEN)
    await page.getByRole('button', { name: text.add }).click()

    // Both channels are live as every channel was; the second becomes a test
    const testChannel = page
      .getByRole('radiogroup')
      .filter({ has: page.getByRole('radio', { name: text.test }) })
      .last()
    await expect(page.getByRole('radio', { name: text.live, checked: true })).toHaveCount(2)
    await testChannel.getByRole('radio', { name: text.test }).click()
    await expect(testChannel.getByRole('radio', { name: text.test, checked: true })).toBeVisible()
    await noOverflow(page)

    // A post by the press goes to the test channel alone, and takes no news
    await page.getByRole('button', { name: text.post }).click()
    await expect(page.getByText(text.posted)).toBeVisible()
    await expect
      .poll(() => sentBy(page, TEST_TOKEN), { timeout: 30_000 })
      .toContainEqual(expect.stringContaining(text.title))
    expect(await sentBy(page, liveToken)).toEqual([])

    // The bot runs one run at a time: the next press waits for the end of this one
    await expect
      .poll(
        async () =>
          ((await (await page.request.get(`/api/bots/${id}/runs`)).json()) as { runs: { state: string }[] }).runs[0]
            ?.state,
        {
          timeout: 30_000
        }
      )
      .toBe('published')

    // The next run still finds the same news and publishes them in the live channel; the test one is left alone
    await page.goto(`/${language}/app/bots/${id}`)
    await page.getByRole('button', { name: text.run }).click()
    await expect
      .poll(() => sentBy(page, liveToken), { timeout: 30_000 })
      .toContainEqual(expect.stringContaining(text.title))
    expect(await sentBy(page, TEST_TOKEN)).toHaveLength(1)

    // The last live channel is switched only after a question
    await page.goto(`/${language}/app/bots/${id}/channels`)
    const live = page.getByRole('radiogroup').first()
    await live.getByRole('radio', { name: text.off }).click()
    await expect(page.getByText(text.lastLive)).toBeVisible()
    await noOverflow(page)
    await page.getByRole('button', { name: text.yes }).click()
    await expect(live.getByRole('radio', { name: text.off, checked: true })).toBeVisible()
  })
}
