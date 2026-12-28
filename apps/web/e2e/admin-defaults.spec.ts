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
    notFound: 'Сторінку не знайдено'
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
    notFound: 'Page not found'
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
