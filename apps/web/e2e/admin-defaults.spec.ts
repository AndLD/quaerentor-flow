import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { makeBot, noOverflow } from './support/bots'

// The defaults of the service in the admin area (task 13.14): the schedule a new bot starts with and the limits of a plan are changed on the
// page, a bot made afterwards takes the schedule, and the bot that existed keeps its own. The specs run side by side against one service, so
// each change is put back at once, by the page and, if the spec fails halfway, by the API.

// The service has one state of defaults: the two languages and their tests take turns, so that no change is read by a test of the other
test.describe.configure({ mode: 'serial' })

const TEXT = {
  uk: {
    title: 'Типові значення сервісу',
    schedule: 'Розклад нового бота',
    time: 'Час 1',
    secondTime: 'Час 2',
    addTime: 'Додати час',
    removeTime: 'Прибрати час 2',
    save: 'Зберегти розклад',
    saved: 'Збережено. Наступний створений бот працюватиме за цим розкладом.',
    invalid: /^Вкажіть щонайменше один час доби/,
    plan: 'Тариф Безкоштовний',
    tests: 'Перевірки запитів даних за 24 години',
    savePlan: 'Зберегти ліміти тарифу Безкоштовний',
    savedPlan: 'Збережено. Ліміти тарифу Безкоштовний діють відтепер.',
    notFound: 'Сторінку не знайдено',
    newBots: 'Нові боти',
    plansAndPresets: 'Тарифи й набори',
    plansTitle: 'Ліміти тарифів',
    freeTests: 'Безкоштовні тести',
    testLimits: 'Ліміти тестового режиму',
    perUser: 'Тестових запусків користувача загалом',
    saveLimits: 'Зберегти ліміти',
    savedLimits: 'Збережено.',
    presets: 'Набори лімітів',
    elsewhere: 'Налаштування на інших сторінках',
    outside: 'Зовнішні джерела',
    search: 'Пошукові сервіси нового бота',
    googleNews: 'Google News',
    bingNews: 'Bing News',
    saveSearch: 'Зберегти пошукові сервіси',
    savedSearch: 'Збережено. Наступний створений бот почне з цими сервісами.',
    lastOn: 'Один пошуковий сервіс лишається ввімкненим, інакше новому боту нічого буде шукати.'
  },
  en: {
    title: 'Defaults of the service',
    schedule: 'Schedule of a new bot',
    time: 'Time 1',
    secondTime: 'Time 2',
    addTime: 'Add a time',
    removeTime: 'Remove time 2',
    save: 'Save the schedule',
    saved: 'Saved. The next bot made starts on this schedule.',
    invalid: /^Give at least one time of day/,
    plan: 'Plan Free',
    tests: 'Tests of data requests in 24 hours',
    savePlan: 'Save the limits of Free',
    savedPlan: 'Saved. The limits of Free hold from now.',
    notFound: 'Page not found',
    newBots: 'New bots',
    plansAndPresets: 'Plans and presets',
    plansTitle: 'Limits of the plans',
    freeTests: 'Free tests',
    testLimits: 'Limits of the test mode',
    perUser: 'Test runs of a user in all',
    saveLimits: 'Save the limits',
    savedLimits: 'Saved.',
    presets: 'Presets of limits',
    elsewhere: 'Kept on other pages',
    outside: 'Outside sources',
    search: 'Search services of a new bot',
    googleNews: 'Google News',
    bingNews: 'Bing News',
    saveSearch: 'Save the search services',
    savedSearch: 'Saved. The next bot made starts with these services.',
    lastOn: 'One search service stays on, or a new bot would have nothing to search.'
  }
} as const satisfies Record<Language, object>

const FREE = {
  bots: 1,
  topicsPerBot: 2,
  runsPer24Hours: 2,
  fixedItemsPerBot: 0,
  retentionDays: 14,
  dataRequestTestsPerDay: 20,
  sentenceLength: 500,
  guestsPerBot: 1
}

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the defaults of the service in the admin area in ${language}`, () => {
    test('changes the schedule of a new bot, which the next bot takes and no bot that exists does', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['defaults.manage'])
      // The Free plan allows a bot: the bot made before the change and the one made after it are two users'
      const user = await (await browser.newContext()).newPage()
      await signedInAccount(user, language)
      const later = await (await browser.newContext()).newPage()
      await signedInAccount(later, language)
      const timesOf = async (id: string, by = user): Promise<string[]> =>
        (
          (await (await by.request.get(`/api/bots/${id}`)).json()) as {
            configuration: { schedule: { times: string[] } }
          }
        ).configuration.schedule.times
      try {
        const before = await makeBot(user, language, 'Before')
        await page.goto(`/${language}/admin/defaults`)
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.title)
        await noOverflow(page)

        const form = page.getByRole('form', { name: text.schedule })
        // Two times that are too close are refused with a word, and nothing is sent
        await form.getByLabel(text.time).fill('06:15')
        await form.getByRole('button', { name: text.addTime }).click()
        await form.getByLabel(text.secondTime).fill('07:00')
        await form.getByRole('button', { name: text.save }).click()
        await expect(form.getByRole('alert')).toContainText(text.invalid)

        await form.getByRole('button', { name: text.removeTime }).click()
        await form.getByRole('button', { name: text.save }).click()
        await expect(form.getByRole('status')).toHaveText(text.saved)

        await page.reload()
        await expect(page.getByRole('form', { name: text.schedule }).getByLabel(text.time)).toHaveValue('06:15')
        await noOverflow(page)
        const after = await makeBot(later, language, 'After')
        expect(await timesOf(after, later)).toEqual(['06:15'])
        expect(await timesOf(before)).toEqual(['09:00'])
      } finally {
        await page.request.put('/api/admin/defaults/schedule', { data: { times: ['09:00'] } })
        await user.context().close()
        await later.context().close()
      }
    })

    test('chooses the search services of a new bot, which the next bot has and no bot that exists does, at the width of a phone (28.7)', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['defaults.manage'])
      await page.setViewportSize({ width: 360, height: 740 })
      const user = await (await browser.newContext()).newPage()
      await signedInAccount(user, language)
      const later = await (await browser.newContext()).newPage()
      await signedInAccount(later, language)
      const searchOf = async (id: string, by = user): Promise<(string | boolean)[][]> =>
        (
          (await (await by.request.get(`/api/bots/${id}`)).json()) as {
            configuration: { sources: { sources: { kind: string; enabled: boolean }[] } }
          }
        ).configuration.sources.sources.map(({ kind, enabled }) => [kind, enabled])
      try {
        const before = await makeBot(user, language, 'Before')
        expect(await searchOf(before)).toEqual([
          ['google-news-rss', true],
          ['bing-news-rss', false]
        ])
        await page.goto(`/${language}/admin/defaults`)
        const form = page.getByRole('form', { name: text.search })
        await expect(form.getByRole('checkbox', { name: text.googleNews })).toBeChecked()
        await expect(form.getByRole('checkbox', { name: text.bingNews })).not.toBeChecked()
        await noOverflow(page)

        // The last service that is on stays on: nothing is sent, and the reason is said
        await form.getByRole('checkbox', { name: text.googleNews }).click()
        await form.getByRole('button', { name: text.saveSearch }).click()
        await expect(form.getByRole('alert')).toHaveText(text.lastOn)
        await expect(form.getByRole('status')).toHaveCount(0)
        await form.getByRole('checkbox', { name: text.googleNews }).click()

        await form.getByRole('checkbox', { name: text.bingNews }).click()
        await form.getByRole('button', { name: text.saveSearch }).click()
        await expect(form.getByRole('status')).toHaveText(text.savedSearch)
        await noOverflow(page)

        await page.reload()
        await expect(
          page.getByRole('form', { name: text.search }).getByRole('checkbox', { name: text.bingNews })
        ).toBeChecked()
        const after = await makeBot(later, language, 'After')
        expect(await searchOf(after, later)).toEqual([
          ['google-news-rss', true],
          ['bing-news-rss', true]
        ])
        // A bot that exists keeps what it has, and its user finds Bing News off in its sources
        expect(await searchOf(before)).toEqual([
          ['google-news-rss', true],
          ['bing-news-rss', false]
        ])
        await later.goto(`/${language}/app/bots/${after}/search`)
        await expect(later.getByRole('checkbox', { name: text.bingNews })).toBeChecked()
        await expect(later.getByRole('checkbox', { name: text.googleNews })).toBeChecked()
        await user.goto(`/${language}/app/bots/${before}/search`)
        await expect(user.getByRole('checkbox', { name: text.bingNews })).not.toBeChecked()
      } finally {
        await page.request.put('/api/admin/defaults/new-bot-search', { data: { googleNews: true, bingNews: false } })
        await user.context().close()
        await later.context().close()
      }
    })

    test('changes the limits of a plan, which the plans list shows at once, and puts them back', async ({ page }) => {
      await adminOf(page, language, ['defaults.manage'])
      try {
        await page.goto(`/${language}/admin/defaults`)
        const form = page.getByRole('form', { name: text.plan })
        await expect(form.getByLabel(text.tests)).toHaveValue('20')

        await form.getByLabel(text.tests).fill('')
        await form.getByRole('button', { name: text.savePlan }).click()
        await expect(form.getByRole('status')).toHaveCount(0)
        await form.getByLabel(text.tests).fill('21')
        await form.getByRole('button', { name: text.savePlan }).click()
        await expect(form.getByRole('status')).toHaveText(text.savedPlan)
        const listed = (await (await page.request.get('/api/plans')).json()) as { plans: { limits: object }[] }
        expect(listed.plans[0]?.limits).toEqual({ ...FREE, dataRequestTestsPerDay: 21 })
        await noOverflow(page)

        await form.getByLabel(text.tests).fill('20')
        await form.getByRole('button', { name: text.savePlan }).click()
        await expect(form.getByRole('status')).toHaveText(text.savedPlan)
      } finally {
        await page.request.put('/api/admin/defaults/plans/free', { data: FREE })
      }
    })

    test('has a section for each address, and the page opens at the one that the address names, once its data is there', async ({
      page
    }) => {
      await adminOf(page, language, ['defaults.manage', 'users.limits', 'dashboard.view'])
      const headings: Record<string, string> = {
        'new-bots': text.newBots,
        plans: text.plansTitle,
        presets: text.presets,
        'free-tests': text.freeTests
      }
      for (const [anchor, heading] of Object.entries(headings)) {
        await page.goto(`/${language}/admin/defaults#${anchor}`)
        await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible()
        await expect(page.locator(`#${anchor}`)).toBeInViewport()
        if (anchor !== 'new-bots') expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
        await noOverflow(page)
      }
    })

    test('changes a limit of the free tests on the page, reached from the dashboard at the width of a phone, and puts it back', async ({
      page
    }) => {
      await adminOf(page, language, ['defaults.manage', 'dashboard.view'])
      await page.setViewportSize({ width: 360, height: 740 })
      const read = async (): Promise<Record<string, number>> =>
        ((await (await page.request.get('/api/admin/service')).json()) as { limits: Record<string, number> }).limits
      const before = await read()
      try {
        await page.goto(`/${language}/admin/dashboard`)
        await page.getByRole('link', { name: text.freeTests }).click()
        await expect(page).toHaveURL(/\/admin\/defaults#free-tests$/)
        await expect(page.locator('#free-tests')).toBeInViewport()
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
        await noOverflow(page)

        const form = page.getByRole('form', { name: text.testLimits })
        await form.getByLabel(text.perUser).fill(String((before.perUser ?? 0) + 1))
        await form.getByRole('button', { name: text.saveLimits }).click()
        await expect(form.getByRole('status')).toHaveText(text.savedLimits)
        expect((await read()).perUser).toBe((before.perUser ?? 0) + 1)
      } finally {
        await page.request.put('/api/admin/service/test-limits', { data: before })
      }
    })

    test('shows an admin with users.limits alone the presets and no other section, and keeps the other routes shut', async ({
      page
    }) => {
      await adminOf(page, language, ['users.limits'])

      await page.goto(`/${language}/admin/defaults`)

      await expect(page.getByRole('heading', { level: 2, name: text.plansAndPresets })).toBeVisible()
      await expect(page.locator('#presets')).toBeVisible()
      await expect(page.locator('#new-bots, #plans, #free-tests')).toHaveCount(0)
      await expect(page.getByRole('form', { name: text.schedule })).toHaveCount(0)
      expect((await page.request.get('/api/admin/defaults')).status()).toBe(403)
      expect((await page.request.get('/api/admin/limit-presets')).status()).toBe(200)
    })

    test('ends with a link to the settings kept elsewhere, to an admin who may open their page alone', async ({
      page
    }) => {
      await adminOf(page, language, ['defaults.manage', 'outside.manage'])

      await page.goto(`/${language}/admin/defaults`)
      // The menu names the page too: the link that this page ends with is in its last section
      const link = page.locator('#elsewhere').getByRole('link', { name: text.outside, exact: true })
      await expect(page.getByRole('heading', { level: 2, name: text.elsewhere })).toBeVisible()
      await link.click()
      await expect(page).toHaveURL(new RegExp(`/${language}/admin/outside-sources$`))
    })

    test('is not there for an admin without the permission', async ({ page }) => {
      await adminOf(page, language, ['users.view'])

      await page.goto(`/${language}/admin/defaults`)

      await expect(page.getByRole('heading', { name: text.notFound })).toBeVisible()
      expect((await page.request.get('/api/admin/defaults')).status()).toBe(403)
      expect((await page.request.put('/api/admin/defaults/schedule', { data: { times: ['08:00'] } })).status()).toBe(
        403
      )
    })
  })
}
