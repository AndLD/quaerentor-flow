import { expect, type Page, test } from '@playwright/test'
import { type Language, PASSWORD, STUB_CODE, uniqueEmail } from './support/account'
import { noOverflow } from './support/bots'
import { TEXTS as ACCOUNT } from './support/texts'

const TEXTS = {
  uk: {
    title: 'Налаштуйте свого першого бота',
    newKey: 'Ключ Google Gemini',
    saveKey: 'Перевірити й зберегти ключ Google Gemini',
    keyKept: /Ключ збережено, закінчується на …gggg/,
    next: 'Далі',
    tourNext: 'Далі',
    example: 'Космос',
    botName: 'Новини космосу',
    create: 'Створити бота',
    channel: 'Адреса каналу',
    token: 'Токен бота',
    add: 'Перевірити й додати',
    added: /@energy_channel додано/,
    template: /@energy_channel/,
    ready: 'Бот готовий до запуску',
    finish: 'Завершити й відкрити бота',
    tour: 'Короткий тур кабінетом',
    stops: ['Огляд', 'Боти', 'Ключі', 'Налаштування'],
    finishTour: 'Завершити тур',
    again: 'Показати тур знову',
    end: 'Закрити тур',
    setupAgain: 'Почати налаштування знову',
    skip: 'Пропустити налаштування'
  },
  en: {
    title: 'Set up your first bot',
    newKey: 'Google Gemini key',
    saveKey: 'Check and save the Google Gemini key',
    keyKept: /Key set, ending …gggg/,
    next: 'Continue',
    tourNext: 'Next',
    example: 'Space',
    botName: 'Space news',
    create: 'Create the bot',
    channel: 'Channel address',
    token: 'Bot token',
    add: 'Check and add',
    added: /@energy_channel is added/,
    template: /@energy_channel/,
    ready: 'Your bot is ready to run',
    finish: 'Finish and open the bot',
    tour: 'A short tour of the cabinet',
    stops: ['Overview', 'Bots', 'Keys', 'Settings'],
    finishTour: 'Finish the tour',
    again: 'Show the tour again',
    end: 'End the tour',
    setupAgain: 'Start the setup again',
    skip: 'Skip the setup'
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

for (const language of ['uk', 'en'] as const) {
  const text = TEXTS[language]

  test.describe(`the guides of a new user in ${language}`, () => {
    test('lead from the sign-up to a bot ready to run, then show the cabinet, and do not start again', async ({
      page,
      browser
    }) => {
      const email = await signUpAndIn(page, language)

      // The keys
      await expect(page).toHaveURL(`/${language}/app/welcome`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await page.getByLabel(text.newKey, { exact: true }).fill(KEY)
      await page.getByRole('button', { name: text.saveKey }).click()
      await expect(page.getByText(text.keyKept)).toBeVisible()
      await noOverflow(page)
      await page.getByRole('link', { name: text.next }).click()

      // The bot, from an example of a topic
      await page.getByRole('button', { name: text.example }).click()
      await noOverflow(page)
      await page.getByRole('button', { name: text.create }).click()

      // Its channel
      await expect(page).toHaveURL(new RegExp(`/${language}/app/welcome\\?step=channel&bot=`))
      const id = new URL(page.url()).searchParams.get('bot') ?? ''
      await page.getByLabel(text.channel).fill('@energy_channel')
      await page.getByLabel(text.token).fill(TOKEN)
      await page.getByRole('button', { name: text.add }).click()
      await expect(page.getByRole('status')).toHaveText(text.added)
      await noOverflow(page)
      await page.getByRole('link', { name: text.next }).click()

      // The look of its post, in the editor of the templates
      await expect(page).toHaveURL(new RegExp(`step=post`))
      await expect(page.getByRole('region', { name: text.template }).first()).toBeVisible()
      await noOverflow(page)
      await page.getByRole('link', { name: text.next }).click()

      // Ready to run
      await expect(page.getByRole('region', { name: text.ready })).toContainText('09:00')
      await noOverflow(page)
      await page.getByRole('button', { name: text.finish }).click()
      await expect(page).toHaveURL(`/${language}/app/bots/${id}`)
      const bot = (await (await page.request.get(`/api/bots/${id}`)).json()) as {
        name: string
        configuration: { destinations: unknown[] }
      }
      expect(bot.name).toBe(text.botName)
      expect(bot.configuration.destinations).toHaveLength(1)

      // The tour of the cabinet, from page to page
      const tour = page.getByRole('region', { name: text.tour })
      await expect(tour).toBeVisible()
      await noOverflow(page)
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

      // Both start again from the settings
      await page.goto(`/${language}/app/settings`)
      await page.getByRole('button', { name: text.again }).click()
      await expect(page).toHaveURL(`/${language}/app`)
      await expect(tour).toBeVisible()
      await page.getByRole('button', { name: text.end }).click()
      await expect(tour).toHaveCount(0)
      await page.reload()
      await expect(tour).toHaveCount(0)
      await page.goto(`/${language}/app/settings`)
      await page.getByRole('link', { name: text.setupAgain }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
      await expect(page).toHaveURL(`/${language}/app/welcome`)
    })

    test('are skipped, and the onboarding does not come back', async ({ page }) => {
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
