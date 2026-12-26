import type { BotConfiguration } from '@quaerentor/contracts'
import { expect, type Page, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { makePublishingBot, newestRun, noOverflow } from './support/bots'

const WORDS = {
  uk: {
    schedule: 'Розклад пошуку',
    time: 'Час 1',
    saveDraft: 'Зберегти як чернетку',
    saveToDraft: 'Зберегти в чернетку',
    savedDraft: /Збережено в чернетку/,
    banner: 'Ви редагуєте чернетку. Робочі налаштування інші.',
    live: 'Дивитися робочі налаштування',
    liveBanner: 'Ви бачите робочі налаштування. Поруч стоїть чернетка цього бота.',
    toChanges: 'Що відрізняється, опублікувати чи скасувати',
    changesTitle: 'Що змінює чернетка',
    change: /Розклад: .* → 18:15/,
    liveMoved: 'Робочі налаштування змінилися тим часом',
    publishOver: 'Опублікувати поверх робочих змін',
    published: 'Опубліковано. Діє з наступного запуску.',
    discard: 'Скасувати чернетку',
    confirm: 'Так, скасувати',
    none: /У цього бота немає чернетки/,
    preview: 'Переглянути допис',
    ranWith: 'Чернетка такою, якою вона була на початку запуску',
    testLive: 'Перевіряти робочі налаштування',
    tryingLive: 'Перевірки зараз беруть робочі налаштування.',
    tryingDraft: 'Перевірки зараз беруть чернетку.'
  },
  en: {
    schedule: 'Search schedule',
    time: 'Time 1',
    saveDraft: 'Save as a draft',
    saveToDraft: 'Save to the draft',
    savedDraft: /Saved to the draft/,
    banner: 'You are editing the draft. The live settings are others.',
    live: 'See the live settings',
    liveBanner: 'You see the live settings. A draft of this bot stands beside them.',
    toChanges: 'What differs, publish or discard',
    changesTitle: 'What the draft changes',
    change: /The schedule: .* → 18:15/,
    liveMoved: 'The live settings were saved meanwhile',
    publishOver: 'Publish over the live changes',
    published: 'Published. It holds from the next run.',
    discard: 'Discard the draft',
    confirm: 'Yes, discard it',
    none: /This bot has no draft/,
    preview: 'Preview a post',
    ranWith: 'The draft, as it was when the run started',
    testLive: 'Test the live settings instead',
    tryingLive: 'Tests now take the live settings.',
    tryingDraft: 'Tests now take the draft.'
  }
} as const

interface BotAnswer {
  readonly version: number
  readonly configuration: BotConfiguration
}
interface DraftAnswer {
  readonly draft: { revision: number } | null
  readonly live: BotAnswer
}

const botOf = async (page: Page, id: string): Promise<BotAnswer> =>
  (await (await page.request.get(`/api/bots/${id}`)).json()) as BotAnswer
const draftOf = async (page: Page, id: string): Promise<DraftAnswer> =>
  (await (await page.request.get(`/api/bots/${id}/draft`)).json()) as DraftAnswer

/** Waits for the newest run of a bot to end, as the bot runs one run at a time. */
const runEnded = (page: Page, id: string): Promise<void> =>
  expect.poll(async () => (await newestRun(page, id)).state, { timeout: 30_000 }).toMatch(/previewed|published/)

for (const language of ['uk', 'en'] as const) {
  const text = WORDS[language]

  test(`a draft of the settings is changed, tried, compared and published, beside the live ones (${language})`, async ({
    page
  }) => {
    test.slow()
    await signedInAccount(page, language)
    const { id } = await makePublishingBot(page, language)
    const before = await botOf(page, id)

    // The first press of "Save as a draft" makes the draft; the live settings stay
    await page.goto(`/${language}/app/bots/${id}/schedule`)
    await expect(page.getByTestId('draft-banner')).toHaveCount(0)
    await page.getByLabel(text.time).fill('18:15')
    await page.getByRole('button', { name: text.saveDraft }).click()
    await expect(page.getByRole('status').filter({ hasText: text.savedDraft })).toBeVisible()
    await page.reload()
    await expect(page.getByTestId('draft-banner')).toContainText(text.banner)
    await expect(page.getByLabel(text.time)).toHaveValue('18:15')
    await expect(page.getByRole('button', { name: text.saveToDraft })).toBeVisible()
    await expect(page.getByRole('button', { name: text.saveDraft })).toHaveCount(0)
    await noOverflow(page)
    expect(await botOf(page, id)).toEqual(before)

    // The live settings are one click away, and say there is a draft
    await page.getByTestId('to-live').click()
    await expect(page.getByTestId('draft-banner')).toContainText(text.liveBanner)
    await expect(page.getByLabel(text.time)).not.toHaveValue('18:15')

    // A preview takes the draft, and its page says so and keeps what it ran with
    await page.goto(`/${language}/app/bots/${id}`)
    await expect(page.getByTestId('try-settings')).toContainText(text.tryingDraft)
    await page.getByRole('button', { name: text.preview }).click()
    await expect(page.getByText(text.ranWith)).toBeVisible()
    await noOverflow(page)
    await runEnded(page, id)
    const { runs } = (await (await page.request.get(`/api/bots/${id}/runs`)).json()) as {
      runs: { botVersion: number; draft?: true }[]
    }
    expect(runs[0]).toMatchObject({ draft: true })
    expect(runs[0]?.botVersion).toBeLessThan(0)

    // The live settings may be tried instead: that run names no draft
    await page.goto(`/${language}/app/bots/${id}`)
    await page.getByTestId('switch-try-settings').click()
    await expect(page.getByTestId('try-settings')).toContainText(text.tryingLive)
    await page.getByRole('button', { name: text.preview }).click()
    await page.waitForURL(/\/runs\/[0-9a-f-]+$/)
    await expect(page.getByText(text.ranWith)).toHaveCount(0)
    await runEnded(page, id)

    // What differs is told in plain words
    await page.goto(`/${language}/app/bots/${id}/draft`)
    await expect(page.getByRole('heading', { name: text.changesTitle })).toBeVisible()
    await expect(page.getByTestId('draft-change').filter({ hasText: text.change })).toBeVisible()
    await noOverflow(page)

    // The live settings were saved meanwhile: both changes are seen, and the publishing says it writes over them
    await page.request.put(`/api/bots/${id}`, {
      data: { version: before.version, configuration: { ...before.configuration, itemLimit: 10 } }
    })
    await page.reload()
    await expect(page.getByRole('heading', { name: text.liveMoved })).toBeVisible()
    await noOverflow(page)
    await page.getByRole('button', { name: text.publishOver }).click()
    // The confirmation lives in the card that the page's refresh takes away once the draft is published, so it may be gone before it is looked for (it was
    // on the phone, now and then): what stays is that the page says the draft is gone
    await expect(page.getByText(text.published).or(page.getByText(text.none))).toBeVisible()
    const live = await botOf(page, id)
    expect(live.configuration.schedule.times).toEqual(['18:15'])
    expect(live.configuration.itemLimit).toBe(before.configuration.itemLimit)
    expect(live.version).toBe(before.version + 2)
    expect((await draftOf(page, id)).draft).toBeNull()

    // A draft is discarded after one question, and the live settings stay
    await page.request.put(`/api/bots/${id}/draft`, {
      data: { version: live.version, configuration: { ...live.configuration, itemLimit: 5 } }
    })
    await page.goto(`/${language}/app/bots/${id}/draft`)
    await page.getByTestId('discard-draft').click()
    await noOverflow(page)
    await page.getByTestId('confirm-discard').click()
    await expect(page.getByText(text.none)).toBeVisible()
    expect(await botOf(page, id)).toEqual(live)
  })
}
