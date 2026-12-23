import { type Browser, expect, type Page, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'

// The maintenance mode (task 14.6). It is the service's one state, which every spec reads, so this spec runs by itself, after the others
// (playwright.config.ts), and leaves the service out of maintenance as it found it: the admin who ends it is made before it starts, since a
// sign-up is a change that the maintenance refuses.

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

const TEXT = {
  uk: {
    pageTitle: 'Режим технічних робіт',
    off: 'Технічних робіт немає',
    announced: 'Оголошено',
    on: 'Тривають',
    atTime: 'На певний час',
    startsAt: 'Початок о',
    endLabel: 'Очікуване завершення (необов’язково)',
    announce: 'Оголосити',
    startNow: 'Почати зараз',
    startConfirm: 'Почати технічні роботи',
    endButton: 'Завершити технічні роботи',
    cancelButton: 'Скасувати оголошення',
    noEnd: 'Час завершення не повідомлено',
    publicTitle: 'Тривають технічні роботи',
    until: /^Очікуємо завершити орієнтовно о .*20\d\d/,
    unknownEnd: 'Коли роботи завершаться, поки невідомо.',
    admins: 'Адміністраторам: увійти',
    refused: 'Сервіс на технічних роботах',
    signIn: 'Вхід'
  },
  en: {
    pageTitle: 'Maintenance mode',
    off: 'No maintenance',
    announced: 'Announced',
    on: 'On',
    atTime: 'At a time',
    startsAt: 'Starts at',
    endLabel: 'Expected end (optional)',
    announce: 'Announce',
    startNow: 'Start now',
    startConfirm: 'Start the maintenance',
    endButton: 'End the maintenance',
    cancelButton: 'Cancel the announcement',
    noEnd: 'No end time is told',
    publicTitle: 'Maintenance in progress',
    until: /^Expected to end around .*20\d\d/,
    unknownEnd: 'We do not know yet when it ends.',
    admins: 'Administrators: sign in',
    refused: 'The service is under maintenance',
    signIn: 'Sign in'
  }
} as const satisfies Record<Language, object>

/** What a `datetime-local` input takes for a moment of the clock of UTC, which is not the admin's zone: a moment far enough ahead stays ahead in any zone, and the answer is checked by its year only. */
const inputAt = (ms: number): string => new Date(Date.now() + ms).toISOString().slice(0, 16)

/** A visitor with no session, who reads the website as everyone does. */
const visitor = async (browser: Browser): Promise<Page> => (await browser.newContext()).newPage()

test.describe.configure({ mode: 'serial' })

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the maintenance mode in ${language}`, () => {
    let admin: Page
    let user: Page

    test.beforeAll(async ({ browser }) => {
      admin = await (await browser.newContext()).newPage()
      await adminOf(admin, language, ['maintenance.manage'])
      user = await (await browser.newContext()).newPage()
      await signedInAccount(user, language)
    })

    test.afterAll(async () => {
      // Whatever a test left, the service goes on as it was
      await admin.request.delete('/api/admin/maintenance')
      await admin.context().close()
      await user.context().close()
    })

    test('is closed to an admin without the permission and to everyone else', async ({ browser }) => {
      const other = await visitor(browser)
      await adminOf(other, language, ['content.manage'])
      expect((await other.goto(`/${language}/admin/maintenance`))?.status()).toBe(404)
      expect((await other.request.put('/api/admin/maintenance', { data: {} })).status()).toBe(403)
      expect((await (await visitor(browser)).request.put('/api/admin/maintenance', { data: {} })).status()).toBe(401)
    })

    test('announces a maintenance and cancels it, with the website open until it starts', async ({ browser }) => {
      await admin.goto(`/${language}/admin/maintenance`)
      await expect(admin.getByRole('heading', { level: 1 })).toHaveText(text.pageTitle)
      await expect(admin.getByTestId('maintenance-status')).toHaveText(text.off)
      expect(await fitsDevice(admin)).toBe(true)

      await admin.getByRole('radio', { name: text.atTime }).check()
      await admin.getByLabel(text.startsAt).fill(inputAt(3 * DAY_MS))
      await admin.getByLabel(text.endLabel).fill(inputAt(3 * DAY_MS + 2 * HOUR_MS))
      await admin.getByRole('button', { name: text.announce }).click()
      await expect(admin.getByTestId('maintenance-status')).toHaveText(text.announced)
      await expect(admin.getByTestId('maintenance-starts')).toContainText(/20\d\d/)
      await expect(admin.getByTestId('maintenance-expected-end')).toContainText(/20\d\d/)
      expect(await fitsDevice(admin)).toBe(true)

      // The public state tells the time, and the website works as before
      const guest = await visitor(browser)
      const state = await guest.request.get('/api/site/maintenance')
      expect(await state.json()).toMatchObject({ status: 'scheduled' })
      expect(state.headers()['cache-control']).toBe('no-store')
      expect((await guest.goto(`/${language}/plans`))?.status()).toBe(200)
      expect((await user.request.patch('/api/account', { data: { onboardingDone: true } })).status()).toBe(200)

      await admin.getByRole('button', { name: text.cancelButton }).first().click()
      await admin.getByRole('dialog').getByRole('button', { name: text.cancelButton }).click()
      await expect(admin.getByTestId('maintenance-status')).toHaveText(text.off)
      expect(await (await guest.request.get('/api/site/maintenance')).json()).toMatchObject({ status: 'off' })
    })

    test('starts at once with an expected end: every page shows the maintenance page, and the API refuses changes but not the admin area', async ({
      browser
    }) => {
      await admin.goto(`/${language}/admin/maintenance`)
      await admin.getByLabel(text.endLabel).fill(inputAt(DAY_MS))
      await admin.getByRole('button', { name: text.startNow }).click()
      await admin.getByRole('dialog').getByRole('button', { name: text.startConfirm }).click()
      await expect(admin.getByTestId('maintenance-status')).toHaveText(text.on)
      await expect(admin.getByTestId('maintenance-expected-end')).toContainText(/20\d\d/)

      const guest = await visitor(browser)
      for (const path of ['', '/plans', '/privacy', '/sign-up', '/app']) {
        const answer = await guest.goto(`/${language}${path}`)
        expect([path, answer?.status()]).toEqual([path, 503])
        expect(answer?.headers()['retry-after']).toBe('300')
        await expect(guest.getByRole('heading', { level: 1 })).toHaveText(text.publicTitle)
      }
      await expect(guest.getByTestId('maintenance-end')).toHaveText(text.until)
      await expect(guest.getByRole('link', { name: text.admins })).toHaveAttribute(
        'href',
        new RegExp(`^/${language}/sign-in\\?next=%2Fadmin$`)
      )
      expect(await fitsDevice(guest)).toBe(true)

      // The sign-in stays open, so that an admin can get in
      expect((await guest.goto(`/${language}/sign-in`))?.status()).toBe(200)
      await expect(guest.getByRole('heading', { level: 1 })).toHaveText(text.signIn)

      // A change of a user is refused, with a text for it; what only reads goes through
      const refused = await user.request.patch('/api/account', { data: { onboardingDone: true } })
      expect(refused.status()).toBe(503)
      expect(await refused.json()).toMatchObject({ code: 'maintenance' })
      expect((await user.request.get('/api/account')).status()).toBe(200)
      expect((await guest.request.get('/api/site/maintenance')).status()).toBe(200)

      // The admin goes on in the admin area and signs in again
      expect((await admin.goto(`/${language}/admin`))?.status()).toBe(200)
      expect((await admin.goto(`/${language}/admin/maintenance`))?.status()).toBe(200)
      await expect(admin.getByTestId('maintenance-status')).toHaveText(text.on)
      expect(await fitsDevice(admin)).toBe(true)

      await admin.getByRole('button', { name: text.endButton }).first().click()
      await admin.getByRole('dialog').getByRole('button', { name: text.endButton }).click()
      await expect(admin.getByTestId('maintenance-status')).toHaveText(text.off)

      expect((await guest.goto(`/${language}/plans`))?.status()).toBe(200)
      await expect(guest.getByTestId('maintenance-page')).toHaveCount(0)
      expect((await user.request.patch('/api/account', { data: { onboardingDone: true } })).status()).toBe(200)
    })

    test('starts at once with no end time: the page says it is not known, and a write is refused until an admin ends it', async ({
      browser
    }) => {
      await admin.goto(`/${language}/admin/maintenance`)
      await admin.getByRole('button', { name: text.startNow }).click()
      await admin.getByRole('dialog').getByRole('button', { name: text.startConfirm }).click()
      await expect(admin.getByTestId('maintenance-status')).toHaveText(text.on)
      await expect(admin.getByTestId('maintenance-expected-end')).toHaveText(text.noEnd)

      const guest = await visitor(browser)
      expect((await guest.goto(`/${language}`))?.status()).toBe(503)
      await expect(guest.getByTestId('maintenance-no-end')).toHaveText(text.unknownEnd)
      await expect(guest.getByTestId('maintenance-end')).toHaveCount(0)
      expect(await fitsDevice(guest)).toBe(true)
      const refused = await guest.request.post('/api/sign-up', { data: { email: 'late@example.com' } })
      expect(refused.status()).toBe(503)

      expect((await admin.request.delete('/api/admin/maintenance')).status()).toBe(200)
      expect((await guest.goto(`/${language}`))?.status()).toBe(200)
    })
  })
}
