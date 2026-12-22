import { expect, type Page, test } from '@playwright/test'
import { type Language, PASSWORD, STUB_CODE, uniqueEmail } from './support/account'
import { noOverflow } from './support/bots'
import { ADMIN_URL } from './support/ports'
import { TEXTS as ACCOUNT } from './support/texts'

const TEXTS = {
  uk: {
    setup: 'Ваш перший пост',
    card: 'Напишіть, за чим хочете стежити',
    elsewhere: 'Ні, я живу деінде',
    sentence: 'За чим ви хочете стежити?',
    request: 'Новини про нові електростанції',
    ask: 'Запропонувати бота',
    proposal: 'Ваш бот, як його запропоновано',
    name: 'Назва',
    run: 'Запустити безкоштовний тест',
    post: 'Тестовий допис',
    send: 'Надіслати мені в Telegram',
    open: 'Відкрити Telegram',
    sent: 'Надіслано у ваш Telegram.',
    leave: 'Відʼєднати',
    next: 'Це те, що вам потрібно?',
    change: 'Змінити й спробувати ще',
    topic: 'Назва теми',
    retry: 'Зберегти й спробувати ще',
    real: 'Підготувати до роботи',
    title: 'Підготуйте його до справжньої роботи',
    chooseChannel: 'Надсилати в мій канал',
    newKey: 'Ключ Google Gemini',
    saveKey: 'Перевірити й зберегти ключ Google Gemini',
    keyKept: /Ключ збережено, закінчується на …gggg/,
    continue: 'Далі',
    tourNext: 'Далі',
    channel: 'Адреса каналу',
    token: 'Токен бота',
    addChannel: 'Додати канал',
    add: 'Перевірити й додати',
    added: /@energy_channel додано/,
    template: /@energy_channel/,
    ready: 'Бот увімкнений',
    finish: 'Завершити й відкрити бота',
    tour: 'Короткий тур кабінетом',
    stops: ['Огляд', 'Боти', 'Ключі', 'Налаштування'],
    finishTour: 'Завершити тур',
    again: 'Показати тур знову',
    end: 'Закрити тур',
    setupAgain: 'Перший бот і тестовий пост',
    skip: 'Пропустити налаштування',
    example: 'Космос',
    create: 'Створити бота',
    yourBot: 'Ваш бот',
    testCard: 'Протестуйте бота безкоштовно'
  },
  en: {
    setup: 'Your first post',
    card: 'Say what you want to follow',
    elsewhere: 'No, I live elsewhere',
    sentence: 'What do you want to follow?',
    request: 'News about new power stations',
    ask: 'Propose a bot',
    proposal: 'Your bot, as proposed',
    name: 'Name',
    run: 'Run a free test',
    post: 'Test post',
    send: 'Send it to my Telegram',
    open: 'Open Telegram',
    sent: 'Sent to your Telegram.',
    leave: 'Leave',
    next: 'Is this what you need?',
    change: 'Change it and try again',
    topic: 'Name of the topic',
    retry: 'Save and try again',
    real: 'Prepare it for real work',
    title: 'Prepare it for real work',
    newKey: 'Google Gemini key',
    saveKey: 'Check and save the Google Gemini key',
    keyKept: /Key set, ending …gggg/,
    continue: 'Continue',
    tourNext: 'Next',
    channel: 'Channel address',
    token: 'Bot token',
    addChannel: 'Add a channel',
    add: 'Check and add',
    added: /@energy_channel is added/,
    template: /@energy_channel/,
    ready: 'The bot is on',
    chooseChannel: 'Send them to my channel',
    finish: 'Finish and open the bot',
    tour: 'A short tour of the cabinet',
    stops: ['Overview', 'Bots', 'Keys', 'Settings'],
    finishTour: 'Finish the tour',
    again: 'Show the tour again',
    end: 'End the tour',
    setupAgain: 'First bot and test post',
    skip: 'Skip the setup',
    example: 'Space',
    create: 'Create the bot',
    yourBot: 'Your bot',
    testCard: 'Test your bot for free'
  }
} as const

/** Keys and a token of the stubs, which take any. */
const KEY = `AIza-${'g'.repeat(32)}`
const TOKEN = `77700022:${'o'.repeat(35)}`

/** A new person: the sign-up with its code, and the first sign-in, all on the pages. */
async function signUpAndIn(page: Page, language: Language): Promise<string> {
  const text = ACCOUNT[language]
  const email = uniqueEmail('newcomer')
  await page.goto(`/${language}/sign-up`)
  await page.getByLabel(text.email, { exact: true }).fill(email)
  await page.getByLabel(text.password, { exact: true }).fill(PASSWORD)
  await page.getByRole('checkbox', { name: text.terms }).check()
  await page.getByRole('button', { name: text.signUp }).click()
  await page.getByLabel(text.code, { exact: true }).fill(STUB_CODE)
  await page.getByRole('button', { name: text.confirm, exact: true }).click()
  await expect(page).toHaveURL(`/${language}/sign-in?notice=confirmed`)
  await page.getByLabel(text.password, { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: text.signIn }).click()
  return email
}

/** Moves the bot of a test run into the group of the specs' runner, with the source that its stub answers. */
async function readyForTheRunner(page: Page, id: string): Promise<void> {
  const { version, configuration } = (await (await page.request.get(`/api/bots/${id}`)).json()) as {
    version: number
    configuration: { sources: object }
  }
  const tavily = { id: 'tavily', kind: 'tavily', enabled: true, maxCandidates: 30, searchesPerRun: 1, domains: [] }
  const saved = await page.request.put(`/api/bots/${id}`, {
    data: { version, configuration: { ...configuration, sources: { ...configuration.sources, sources: [tavily] } } }
  })
  if (!saved.ok()) throw new Error(`The change of a test bot failed: ${String(saved.status())}`)
  const moved = await page.request.post(`${ADMIN_URL}/?runBot=${id}`)
  if (!moved.ok()) throw new Error(`The move of a test bot failed: ${String(moved.status())}`)
}

// The browser's time zone decides with the account's whether the service's key is spent; 375 px is the narrowest screen of the setup
test.use({ timezoneId: 'Europe/Kyiv', viewport: { width: 375, height: 800 } })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXTS[language]

  test.describe(`the first setup of a new user in ${language}`, () => {
    test('shows a post with no key, takes a change, and leads on to real work', async ({ page, browser, request }) => {
      test.slow()
      const email = await signUpAndIn(page, language)
      await expect(page).toHaveURL(`/${language}/app/welcome`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.setup)
      await noOverflow(page)

      // The bot from one sentence, and its test run, with no key and no channel asked
      await page.route('**/api/bots/*/runs/test', async (route) => {
        await readyForTheRunner(page, route.request().url().split('/').at(-3) ?? '')
        await route.continue()
      })
      const card = page.getByRole('region', { name: text.card })
      await card.getByRole('button', { name: text.elsewhere }).click()
      await card.getByLabel(text.sentence).fill(text.request)
      await card.getByRole('button', { name: text.ask }).click()
      await expect(card.getByText(text.proposal)).toBeVisible({ timeout: 30_000 })
      await card.getByLabel(text.name, { exact: true }).fill('My energy')
      await card.getByRole('button', { name: text.run }).click()
      await page.waitForURL(/\/runs\//)
      const first = page.url()
      const id = /\/bots\/([^/]+)\//.exec(first)?.[1] ?? ''
      const post = page.getByRole('region', { name: text.post })
      await expect(post).toContainText(/\S/, { timeout: 30_000 })
      await noOverflow(page)

      // One press joins the private chat, and the same post comes there
      await page.getByRole('button', { name: text.send }).click()
      const link = await page.getByRole('link', { name: text.open }).getAttribute('href')
      const code = new URL(link ?? '').searchParams.get('start') ?? ''
      const chat = Math.floor(Math.random() * 1_000_000_000) + 1
      await request.get(`${ADMIN_URL}/?startChat=${String(chat)}&username=person_${String(chat)}&code=${code}`)
      await expect(page.getByText(text.sent, { exact: true })).toBeVisible({ timeout: 30_000 })

      // Change it and try again
      const next = page.getByRole('region', { name: text.next })
      await next.getByRole('button', { name: text.change }).click()
      await next.getByLabel(text.topic).first().fill('Solar stations')
      await noOverflow(page)
      await next.getByRole('button', { name: text.retry }).click()
      await expect(page).not.toHaveURL(first, { timeout: 30_000 })
      await expect(post).toContainText(/\S/, { timeout: 30_000 })

      // Real work: the keys, the channel, the look of the post
      await next.getByRole('button', { name: text.real }).click()
      await expect(page).toHaveURL(`/${language}/app/welcome?step=where&bot=${id}`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await page.getByRole('link', { name: text.chooseChannel }).click()
      await page.getByLabel(text.newKey, { exact: true }).fill(KEY)
      await page.getByRole('button', { name: text.saveKey }).click()
      await expect(page.getByText(text.keyKept)).toBeVisible()
      await noOverflow(page)
      await page.getByRole('link', { name: text.continue }).click()

      await page.getByRole('button', { name: text.addChannel }).click()
      await noOverflow(page)
      await page.getByLabel(text.channel).fill('@energy_channel')
      await page.getByLabel(text.token).fill(TOKEN)
      await page.getByRole('button', { name: text.add }).click()
      await expect(page.getByRole('status')).toHaveText(text.added)
      await noOverflow(page)
      await page.getByRole('link', { name: text.continue }).click()

      // The channel is checked, so the next step shows it too; then the look of the post, and the schedule
      await expect(page).toHaveURL(new RegExp('step=channel'))
      await page.getByRole('link', { name: text.continue }).click()
      await expect(page).toHaveURL(new RegExp(`step=post`))
      await expect(page.getByRole('region', { name: text.template }).first()).toBeVisible()
      await noOverflow(page)
      await page.getByRole('link', { name: text.continue }).click()

      await expect(page.getByRole('region', { name: text.ready })).toContainText(/0?9:00/)
      await noOverflow(page)
      await page.getByRole('button', { name: text.finish }).click()
      await expect(page).toHaveURL(`/${language}/app/bots/${id}`)

      // The tour of the cabinet, from page to page
      const tour = page.getByRole('region', { name: text.tour })
      await expect(tour).toBeVisible()
      const paths = ['', '/bots', '/keys', '/settings']
      for (const [index, stop] of text.stops.entries()) {
        await page.getByRole('button', { name: text.tourNext, exact: true }).click()
        await expect(page.getByRole('region', { name: stop, exact: true }).first()).toBeVisible()
        if (index > 0) await expect(page).toHaveURL(`/${language}/app${paths[index] ?? ''}`)
        await noOverflow(page)
      }
      await page.getByRole('button', { name: text.finishTour }).click()
      await expect(page.getByRole('button', { name: text.finishTour })).toHaveCount(0)

      // Another device starts neither of them
      const elsewhere = await browser.newPage()
      const signIn = await elsewhere.request.post('/api/session', { data: { email, password: PASSWORD } })
      expect(signIn.ok()).toBe(true)
      await elsewhere.goto(`/${language}/app`)
      await expect(elsewhere).toHaveURL(`/${language}/app`)
      await expect(elsewhere.getByRole('region', { name: text.tour })).toHaveCount(0)
      await elsewhere.close()

      // Both start again from the settings, where the joined chat's card is read after the page
      await page.goto(`/${language}/app/settings`)
      await expect(page.getByRole('button', { name: text.leave, exact: true })).toBeVisible()
      await noOverflow(page)
      await page.getByRole('button', { name: text.again }).click()
      await expect(tour).toBeVisible()
      await page.getByRole('button', { name: text.end }).click()
      await expect(tour).toHaveCount(0)
      await page.goto(`/${language}/app/settings`)
      await page.getByRole('link', { name: text.setupAgain }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.setup)
    })

    test('left after the bot is made goes on there on another device', async ({ page, browser }) => {
      const email = await signUpAndIn(page, language)
      await page.getByRole('button', { name: text.example }).click()
      await page.getByRole('button', { name: text.create }).click()
      await expect(page.getByRole('region', { name: text.yourBot, exact: true })).toBeVisible()
      await noOverflow(page)

      const elsewhere = await browser.newPage()
      const signIn = await elsewhere.request.post('/api/session', { data: { email, password: PASSWORD } })
      expect(signIn.ok()).toBe(true)
      await elsewhere.goto(`/${language}/app`)
      await expect(elsewhere).toHaveURL(`/${language}/app/welcome`)
      await expect(elsewhere.getByRole('region', { name: text.yourBot, exact: true })).toBeVisible()
      await expect(elsewhere.getByRole('region', { name: text.testCard })).toBeVisible()
      await elsewhere.close()
    })

    test('is skipped, and does not come back', async ({ page }) => {
      await signUpAndIn(page, language)

      await page.getByRole('button', { name: text.skip }).click()
      await expect(page).toHaveURL(`/${language}/app`)
      await expect(page.getByRole('region', { name: text.tour })).toBeVisible()
      await page.getByRole('button', { name: text.end }).click()
      // The card goes once the service has kept the end of the tour: a reload before that would cut the request short
      await expect(page.getByRole('region', { name: text.tour })).toHaveCount(0)
      await page.reload()
      await expect(page).toHaveURL(`/${language}/app`)
      await expect(page.getByRole('region', { name: text.tour })).toHaveCount(0)
    })
  })
}
