import { expect, type Page, test } from '@playwright/test'
import { newBotOf } from '../src/lib/bots/new-bot'
import { type Account, type Language, signedInAccount } from './support/account'

/** From this width the sidebar is shown, and below it is a menu (the shell's own breakpoint). */
const SIDEBAR_WIDTH = 1024
/** Where the backend of the specs lets the specs act as the admin area to come will (apps/api/test/e2e/support/backend.mjs). */
const ADMIN_URL = 'http://127.0.0.1:3105'
const BOT_PAGE = /\/app\/bots\/[0-9a-f-]{36}$/

const BOTS = {
  uk: {
    link: 'Боти',
    menu: 'Меню',
    title: 'Боти',
    yourBots: 'Ваші боти',
    empty: 'Ботів поки немає. Створіть першого нижче.',
    used: (used: number, limit: number): string => `Використано ботів: ${String(used)} із ${String(limit)}`,
    newBot: 'Новий бот',
    name: 'Назва',
    topic: 'Що він має відстежувати?',
    create: 'Створити бота',
    limit: 'Ваш тариф дозволяє не більше ніж 1 бот.',
    state: 'Стан',
    active: 'Працює',
    paused: 'Призупинено',
    noNextRun: 'Немає, поки бота призупинено',
    noRuns: 'Запусків ще не було',
    back: 'Усі боти',
    control: 'Запуск',
    pause: 'Призупинити',
    resume: 'Відновити',
    run: 'Запустити зараз',
    started: 'Запуск розпочато.',
    rename: 'Перейменування',
    save: 'Зберегти',
    saved: 'Збережено.',
    copy: 'Копія',
    makeCopy: 'Зробити копію',
    copyOf: (name: string): string => `${name} (копія)`,
    deleteCard: 'Видалення',
    delete: 'Видалити бота',
    confirm: (name: string): string => `Видалити «${name}»? Це не можна скасувати.`,
    yes: 'Так, видалити',
    keep: 'Залишити'
  },
  en: {
    link: 'Bots',
    menu: 'Menu',
    title: 'Bots',
    yourBots: 'Your bots',
    empty: 'You have no bots yet. Make the first one below.',
    used: (used: number, limit: number): string => `Bots used: ${String(used)} of ${String(limit)}`,
    newBot: 'New bot',
    name: 'Name',
    topic: 'What should it follow?',
    create: 'Create the bot',
    limit: 'Your plan allows at most 1 bot.',
    state: 'State',
    active: 'Active',
    paused: 'Paused',
    noNextRun: 'None while it is paused',
    noRuns: 'No runs yet',
    back: 'All bots',
    control: 'Run',
    pause: 'Pause',
    resume: 'Resume',
    run: 'Run now',
    started: 'The run has started.',
    rename: 'Rename',
    save: 'Save',
    saved: 'Saved.',
    copy: 'Copy',
    makeCopy: 'Make a copy',
    copyOf: (name: string): string => `${name} (copy)`,
    deleteCard: 'Delete',
    delete: 'Delete the bot',
    confirm: (name: string): string => `Delete “${name}”? This cannot be undone.`,
    yes: 'Yes, delete',
    keep: 'Keep it'
  }
} as const satisfies Record<Language, object>

/** A bot made through the API, as the form makes it; its id. */
async function makeBot(page: Page, language: Language, name = 'Energy news'): Promise<string> {
  const response = await page.request.post('/api/bots', { data: newBotOf({ name, topic: 'Energy' }, language) })
  if (!response.ok()) throw new Error(`The making of a test bot failed: ${String(response.status())}`)
  return ((await response.json()) as { id: string }).id
}

/** Lets an account have more bots than the Free plan, as an admin will. */
async function raiseBots(page: Page, { email }: Account): Promise<void> {
  const response = await page.request.post(`${ADMIN_URL}/?raiseBotsOf=${encodeURIComponent(email)}`)
  if (!response.ok()) throw new Error(`The raising of the bots of a test account failed: ${String(response.status())}`)
}

const noOverflow = async (page: Page): Promise<void> => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}

for (const language of ['uk', 'en'] as const) {
  const text = BOTS[language]

  test.describe(`the bots in ${language}`, () => {
    let account: Account

    test.beforeEach(async ({ page }) => {
      account = await signedInAccount(page, language)
    })

    test('are an item of the sidebar or the menu, empty at first with the form of a new bot', async ({ page }) => {
      await page.goto(`/${language}/app`)
      if ((page.viewportSize()?.width ?? 0) < SIDEBAR_WIDTH) await page.getByRole('button', { name: text.menu }).click()

      await page.getByRole('link', { name: text.link }).last().click()

      await expect(page).toHaveURL(`/${language}/app/bots`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      const list = page.getByRole('region', { name: text.yourBots })
      await expect(list.getByText(text.empty)).toBeVisible()
      await expect(list.getByText(text.used(0, 1))).toBeVisible()
      await expect(page.getByRole('region', { name: text.newBot })).toBeVisible()
      await noOverflow(page)
    })

    test('are made from a name and a topic, and the new bot’s page shows its state, next run and last result', async ({
      page
    }) => {
      await page.goto(`/${language}/app/bots`)
      const form = page.getByRole('region', { name: text.newBot })

      await form.getByLabel(text.name).fill('Energy news')
      await form.getByLabel(text.topic).fill('Energy')
      await form.getByRole('button', { name: text.create }).click()

      await expect(page).toHaveURL(BOT_PAGE)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Energy news')
      const state = page.getByRole('region', { name: text.state })
      await expect(state.getByText(text.active, { exact: true })).toBeVisible()
      await expect(state.getByText(text.noNextRun)).toHaveCount(0)
      await expect(state.getByText(text.noRuns)).toBeVisible()
      await noOverflow(page)

      await page.getByRole('link', { name: text.back }).click()
      const list = page.getByRole('region', { name: text.yourBots })
      await expect(list.getByRole('link', { name: 'Energy news' })).toBeVisible()
      await expect(list.getByText(text.used(1, 1))).toBeVisible()
      await expect(list.getByText(text.active, { exact: true })).toBeVisible()
      await noOverflow(page)
    })

    test('are refused past the limit of the plan, which the refusal names', async ({ page }) => {
      await makeBot(page, language)
      await page.goto(`/${language}/app/bots`)
      const form = page.getByRole('region', { name: text.newBot })

      await form.getByLabel(text.name).fill('Second')
      await form.getByLabel(text.topic).fill('Sport')
      await form.getByRole('button', { name: text.create }).click()

      await expect(form.getByRole('alert')).toContainText(text.limit)
      await expect(page).toHaveURL(`/${language}/app/bots`)
      await expect(page.getByRole('region', { name: text.yourBots }).getByRole('link')).toHaveCount(1)
    })

    test('are named by what is typed, which must not be empty', async ({ page }) => {
      const id = await makeBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      const card = page.getByRole('region', { name: text.rename })

      await card.getByLabel(text.name).fill('  Daily energy  ')
      await card.getByRole('button', { name: text.save }).click()

      await expect(card.getByRole('status')).toHaveText(text.saved)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Daily energy')
      await page.reload()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Daily energy')
      await expect(card.getByLabel(text.name)).toHaveValue('Daily energy')

      await card.getByLabel(text.name).fill(' ')
      await card.getByRole('button', { name: text.save }).click()
      await expect(card.getByLabel(text.name)).toHaveAttribute('aria-invalid', 'true')
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Daily energy')
    })

    test('are copied under a name of the language, when the plan allows more bots', async ({ page }) => {
      await raiseBots(page, account)
      const id = await makeBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)

      await page.getByRole('region', { name: text.copy }).getByRole('button', { name: text.makeCopy }).click()

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.copyOf('Energy news'))
      await expect(page).toHaveURL(BOT_PAGE)
      expect(page.url()).not.toContain(id)
      await page.getByRole('link', { name: text.back }).click()
      const list = page.getByRole('region', { name: text.yourBots })
      await expect(list.getByRole('link')).toHaveCount(2)
      await expect(list.getByRole('link', { name: text.copyOf('Energy news') })).toBeVisible()
    })

    test('are not copied past the limit of the plan, which the refusal names', async ({ page }) => {
      const id = await makeBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      const card = page.getByRole('region', { name: text.copy })

      await card.getByRole('button', { name: text.makeCopy }).click()

      await expect(card.getByRole('alert')).toContainText(text.limit)
      await expect(page).toHaveURL(`/${language}/app/bots/${id}`)
    })

    test('are paused and resumed, and a paused bot has no next run and cannot be run now', async ({ page }) => {
      const id = await makeBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      const state = page.getByRole('region', { name: text.state })
      const control = page.getByRole('region', { name: text.control })

      await control.getByRole('button', { name: text.pause }).click()

      await expect(state.getByText(text.paused, { exact: true })).toBeVisible()
      await expect(state.getByText(text.noNextRun)).toBeVisible()
      await expect(control.getByRole('button', { name: text.run })).toBeDisabled()
      await page.getByRole('link', { name: text.back }).click()
      await expect(
        page.getByRole('region', { name: text.yourBots }).getByText(text.paused, { exact: true })
      ).toBeVisible()

      await page.getByRole('link', { name: 'Energy news' }).click()
      await control.getByRole('button', { name: text.resume }).click()

      await expect(state.getByText(text.active, { exact: true })).toBeVisible()
      await expect(state.getByText(text.noNextRun)).toHaveCount(0)
      await expect(control.getByRole('button', { name: text.run })).toBeEnabled()
    })

    test('are run now, and the last result shows the run', async ({ page }) => {
      const id = await makeBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      const state = page.getByRole('region', { name: text.state })
      await expect(state.getByText(text.noRuns)).toBeVisible()

      await page.getByRole('region', { name: text.control }).getByRole('button', { name: text.run }).click()

      await expect(page.getByRole('region', { name: text.control }).getByRole('status')).toHaveText(text.started)
      await expect(state.getByText(text.noRuns)).toHaveCount(0)
      await page.reload()
      await expect(state.getByText(text.noRuns)).toHaveCount(0)
    })

    test('are deleted only after the confirmation, and are gone from the list and the address', async ({ page }) => {
      const id = await makeBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      const card = page.getByRole('region', { name: text.deleteCard })

      await card.getByRole('button', { name: text.delete }).click()
      await expect(card.getByRole('group', { name: text.confirm('Energy news') })).toBeVisible()
      await card.getByRole('button', { name: text.keep }).click()
      await expect(card.getByRole('group')).toHaveCount(0)
      await expect(page).toHaveURL(`/${language}/app/bots/${id}`)

      await card.getByRole('button', { name: text.delete }).click()
      await card.getByRole('button', { name: text.yes }).click()

      await expect(page).toHaveURL(`/${language}/app/bots`)
      await expect(page.getByRole('region', { name: text.yourBots }).getByText(text.empty)).toBeVisible()
      expect((await page.goto(`/${language}/app/bots/${id}`))?.status()).toBe(404)
    })
  })
}
