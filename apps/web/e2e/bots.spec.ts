import { expect, type Page, test } from '@playwright/test'
import { type Account, type Language, signedInAccount } from './support/account'
import { makeBot, noOverflow } from './support/bots'
import { ADMIN_URL } from './support/ports'

/** From this width the sidebar is shown, and below it is a menu (the shell's own breakpoint). */
const SIDEBAR_WIDTH = 1024
const BOT_PAGE = /\/app\/bots\/[0-9a-f-]{36}$/

const BOTS = {
  uk: {
    link: 'Боти',
    menu: 'Меню',
    title: 'Боти',
    yourBots: 'Ваші боти',
    empty: 'Ботів поки немає. Створіть першого нижче.',
    overviewNone: 'Ботів поки немає.',
    overviewMake: 'Створити першого бота',
    overviewAll: 'Усі боти (1)',
    used: (used: number, limit: number): string => `Використано ботів: ${String(used)} із ${String(limit)}`,
    newBot: 'Новий бот',
    name: 'Назва',
    topic: 'Що він має відстежувати?',
    otherTopic: 'daily energy digest',
    caution: 'Це схоже на англійську, а бот пише українською.',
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
    rename: 'Перейменувати бота',
    nameOfBot: 'Назва бота',
    save: 'Зберегти назву',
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
    overviewNone: 'You have no bots yet.',
    overviewMake: 'Make the first bot',
    overviewAll: 'All bots (1)',
    used: (used: number, limit: number): string => `Bots used: ${String(used)} of ${String(limit)}`,
    newBot: 'New bot',
    name: 'Name',
    topic: 'What should it follow?',
    otherTopic: 'Енергетика України',
    caution: 'This looks Ukrainian, and the bot writes in English.',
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
    rename: 'Rename the bot',
    nameOfBot: 'Name of the bot',
    save: 'Save the name',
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

/** Lets an account have more bots than the Free plan, as an admin will. */
async function raiseBots(page: Page, { email }: Account): Promise<void> {
  const response = await page.request.post(`${ADMIN_URL}/?raiseBotsOf=${encodeURIComponent(email)}`)
  if (!response.ok()) throw new Error(`The raising of the bots of a test account failed: ${String(response.status())}`)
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
      // The overview says that there is no bot, once, and leads to making one (I-184)
      const overview = page.getByRole('region', { name: text.yourBots })
      await expect(overview.getByText(text.overviewNone)).toBeVisible()
      await expect(overview.getByRole('link', { name: text.overviewMake })).toHaveAttribute(
        'href',
        `/${language}/app/bots`
      )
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
      // A topic in another language than the posts' gets a caution, which stops nothing (I-93)
      await form.getByLabel(text.topic).fill(text.otherTopic)
      await expect(form.getByText(text.caution)).toBeVisible()
      await noOverflow(page)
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

    test('are listed on the overview with their state and last result, and a link to all of them (I-184)', async ({
      page
    }) => {
      const id = await makeBot(page, language)

      await page.goto(`/${language}/app`)

      const overview = page.getByRole('region', { name: text.yourBots })
      await expect(overview.getByRole('link', { name: 'Energy news' })).toHaveAttribute(
        'href',
        `/${language}/app/bots/${id}`
      )
      await expect(overview.getByText(text.active, { exact: true })).toBeVisible()
      await expect(overview.getByText(text.noRuns)).toBeVisible()
      await expect(overview.getByRole('link', { name: text.overviewAll })).toHaveAttribute(
        'href',
        `/${language}/app/bots`
      )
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

    test('are renamed in the title, by the pencil, and are not when the name is empty or Escape is pressed', async ({
      page
    }) => {
      const id = await makeBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      const title = page.getByRole('heading', { level: 1 })
      const field = page.getByRole('textbox', { name: text.nameOfBot })

      await page.getByRole('button', { name: text.rename }).click()
      await expect(field).toBeFocused()
      await field.fill('  Daily energy  ')
      await page.getByRole('button', { name: text.save }).click()

      await expect(title).toHaveText('Daily energy')
      await expect(field).toHaveCount(0)
      await expect(page.getByRole('button', { name: text.rename })).toBeFocused()
      await page.reload()
      await expect(title).toHaveText('Daily energy')

      await page.getByRole('button', { name: text.rename }).click()
      await expect(field).toHaveValue('Daily energy')
      await field.fill(' ')
      await field.press('Enter')
      await expect(field).toHaveAttribute('aria-invalid', 'true')
      await expect(title).toHaveText('Daily energy')

      await field.fill('Another')
      await field.press('Escape')
      await expect(field).toHaveCount(0)
      await expect(title).toHaveText('Daily energy')

      await page.getByRole('button', { name: text.rename }).click()
      await field.fill('Weekly energy')
      await field.press('Enter')
      await expect(title).toHaveText('Weekly energy')
      await page.getByRole('link', { name: text.back }).click()
      await expect(
        page.getByRole('region', { name: text.yourBots }).getByRole('link', { name: 'Weekly energy' })
      ).toBeVisible()
    })

    test('keep a long name with no spaces inside the width, in the title and in its field', async ({ page }) => {
      const id = await makeBot(page, language, 'W'.repeat(100))
      await page.goto(`/${language}/app/bots/${id}`)
      await noOverflow(page)

      await page.getByRole('button', { name: text.rename }).click()
      await expect(page.getByRole('textbox', { name: text.nameOfBot })).toBeFocused()
      await noOverflow(page)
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

    test('are paused and resumed, and a paused bot has no next run but can still be run now', async ({ page }) => {
      const id = await makeBot(page, language)
      await page.goto(`/${language}/app/bots/${id}`)
      const state = page.getByRole('region', { name: text.state })
      const control = page.getByRole('region', { name: text.control })

      await control.getByRole('button', { name: text.pause }).click()

      await expect(state.getByText(text.paused, { exact: true })).toBeVisible()
      await expect(state.getByText(text.noNextRun)).toBeVisible()
      await expect(control.getByRole('button', { name: text.run })).toBeEnabled()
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
