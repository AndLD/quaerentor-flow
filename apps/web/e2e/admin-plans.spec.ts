import { expect, type Locator, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'
import { ADMIN_URL } from './support/ports'

// The plans of the admin area (task 17.2), in Ukrainian and English, on the desktop and on the phone: the plans with their prices and limits, a changed price
// that the website shows at once, a plan that is hidden or moved, the limits saved from this page, and who may open it. The plans are the service's one state,
// which the plans page and the landing page read, so this spec runs alone, one test after another, and each test puts back what it changed.

/**
 * The store of the stand-in of Creem's API (`apps/api/test/e2e/support/backend.mjs`) is changed before the service is told of a new price, as the store's file
 * says: it sells the Plus month at these cents, or at the catalog's price again with none.
 */
async function sellsAtCreem(page: Page, cents: number): Promise<void> {
  expect((await page.request.post(`${ADMIN_URL}/?creemSells=plus-monthly&cents=${String(cents)}`)).status()).toBe(204)
}

test.describe.configure({ mode: 'serial' })

const LANGUAGES = ['uk', 'en'] as const satisfies readonly AccountLanguage[]

const priceLine = (language: AccountLanguage, month: string, year: string): string =>
  messages[language].Plans.price.replace('{month}', month).replace('{year}', year)

/** The plans as the admin area's route gives them, by id. */
async function plansOf(
  page: Page
): Promise<Record<string, { position: number; visible: boolean; month: number | null }>> {
  const answer = await page.request.get('/api/admin/plans')
  expect(answer.status()).toBe(200)
  const { plans } = (await answer.json()) as {
    plans: { id: string; position: number; visible: boolean; prices: { month: { amountCents: number } | null } }[]
  }
  return Object.fromEntries(
    plans.map(({ id, position, visible, prices }) => [
      id,
      { position, visible, month: prices.month?.amountCents ?? null }
    ])
  )
}

for (const language of LANGUAGES) {
  const words = messages[language]
  const names = words.Landing.plans

  test.describe(`the plans of the admin area in ${language}`, () => {
    test('shows each plan with its prices and limits, and nothing is cut at the width of the device', async ({
      page
    }) => {
      await adminOf(page, language, ['plans.manage'])
      await page.goto(`/${language}/admin/plans`)

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(words.Admin.plansPage.title)
      await expect(page.getByRole('region', { name: 'Free' })).toContainText(words.AdminPlans.noPrice)
      await expect(page.getByTestId('plan-plus-now')).toContainText('$3')
      await expect(page.getByTestId('plan-pro-now')).toContainText('$42')
      await expect(
        page.getByRole('region', { name: 'Plus' }).getByRole('textbox', { name: words.AdminPlans.prices.month })
      ).toHaveValue('3.00')
      expect(await fitsDevice(page)).toBe(true)
    })

    test('changes a price, which the plans page shows at once and the existing price of which is kept, and puts it back', async ({
      page
    }) => {
      await adminOf(page, language, ['plans.manage', 'audit.view'])
      await page.goto(`/${language}/admin/plans`)
      const plus = page.getByRole('region', { name: 'Plus' })
      const before = (await page.request.get('/api/admin/plans')).ok()
      expect(before).toBe(true)

      try {
        await sellsAtCreem(page, 400)
        await plus.getByRole('textbox', { name: words.AdminPlans.prices.month }).fill('4')
        await plus.getByRole('button', { name: words.AdminPlans.prices.save }).click()
        await expect(page.getByTestId('plan-plus-now')).toContainText('$4')

        await page.goto(`/${language}/plans`)
        await expect(page.getByText(priceLine(language, '$4', '$18'))).toBeVisible()
        expect((await plansOf(page))['plus']?.month).toBe(400)
        const log = await page.request.post('/api/admin/audit/search', {
          data: { action: 'plan.prices', target: 'plus' }
        })
        expect(((await log.json()) as { entries: unknown[] }).entries.length).toBeGreaterThanOrEqual(1)
      } finally {
        await sellsAtCreem(page, 300)
        await page.request.put('/api/admin/plans/plus/prices', { data: { monthCents: 300, yearCents: 1800 } })
        await sellsAtCreem(page, 0)
      }
      await page.goto(`/${language}/plans`)
      await expect(page.getByText(priceLine(language, '$3', '$18'))).toBeVisible()
    })

    test('refuses a price that is no amount before anything is sent', async ({ page }) => {
      await adminOf(page, language, ['plans.manage'])
      await page.goto(`/${language}/admin/plans`)
      const plus = page.getByRole('region', { name: 'Plus' })

      await plus.getByRole('textbox', { name: words.AdminPlans.prices.month }).fill('3,5x')
      await plus.getByRole('button', { name: words.AdminPlans.prices.save }).click()

      await expect(plus.getByText(words.AdminPlans.prices.error.replace('{max}', '10000'))).toBeVisible()
      expect((await plansOf(page))['plus']?.month).toBe(300)
    })

    test('hides a plan from the website and shows it again', async ({ page }) => {
      await adminOf(page, language, ['plans.manage'])
      await page.goto(`/${language}/admin/plans`)
      const pro = page.getByRole('region', { name: 'Pro' })

      try {
        await pro.getByRole('checkbox', { name: words.AdminPlans.details.visible }).uncheck()
        await pro.getByRole('button', { name: words.AdminPlans.details.save }).click()
        await expect(pro.getByText(words.AdminPlans.hidden)).toBeVisible()

        await page.goto(`/${language}/plans`)
        await expect(page.getByRole('heading', { level: 2, name: names.plus.title, exact: true })).toBeVisible()
        await expect(page.getByRole('heading', { level: 2, name: names.pro.title, exact: true })).toHaveCount(0)
      } finally {
        await page.request.put('/api/admin/plans/pro', { data: { name: 'Pro', visible: true } })
      }
      await page.goto(`/${language}/plans`)
      await expect(page.getByRole('heading', { level: 2, name: names.pro.title, exact: true })).toBeVisible()
    })

    test('moves a plan, which the plans page follows, and moves it back', async ({ page }) => {
      await adminOf(page, language, ['plans.manage'])
      await page.goto(`/${language}/admin/plans`)

      try {
        await page.getByRole('button', { name: words.AdminPlans.moveUp.replace('{name}', 'Plus') }).click()
        await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('Plus')
        expect((await plansOf(page))['plus']?.position).toBe(1)

        await page.goto(`/${language}/plans`)
        await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(names.plus.title)
      } finally {
        await page.request.put('/api/admin/plans-order', { data: { ids: ['free', 'plus', 'pro', 'custom'] } })
      }
      await page.goto(`/${language}/plans`)
      await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(names.free.title)
    })

    test('keeps the card Contact sales hidden until an admin shows it, takes its form, and lists the request for the admin', async ({
      page
    }) => {
      await adminOf(page, language, ['plans.manage'])
      const form = words.Plans.contactForm
      const sender = `Dana ${language} ${String(Date.now())}`
      const email = `dana-${language}-${String(Date.now())}@example.org`
      const card = (): Locator => page.getByRole('heading', { level: 2, name: names.custom.title, exact: true })

      // Hidden at first: no card on the plans page and no form, and the API closes the form
      await page.goto(`/${language}/plans`)
      await expect(card()).toHaveCount(0)
      await expect(page.getByRole('textbox', { name: form.name })).toHaveCount(0)
      const closed = await page.request.post('/api/plans/contact', { data: { name: sender, email, message: 'Hello' } })
      expect(closed.status()).toBe(404)

      try {
        await page.goto(`/${language}/admin/plans`)
        const custom = page.getByRole('region', { name: 'Contact sales' })
        await expect(custom.getByText(words.AdminPlans.hidden)).toBeVisible()
        await custom.getByRole('checkbox', { name: words.AdminPlans.details.visible }).check()
        await custom.getByRole('button', { name: words.AdminPlans.details.save }).click()
        await expect(custom.getByText(words.AdminPlans.shown)).toBeVisible()

        // Shown: the card has the form, which takes what is written (a visitor who is not signed in sends it too: the API's test says so)
        const visit = page
        await visit.goto(`/${language}/plans`)
        await expect(visit.getByRole('heading', { level: 2, name: names.custom.title, exact: true })).toBeVisible()
        await visit.getByRole('textbox', { name: form.name }).fill(sender)
        await visit.getByRole('textbox', { name: form.email }).fill(email)
        await visit.getByRole('textbox', { name: form.message }).fill(`Forty bots ${sender} <b>please</b>`)
        expect(await fitsDevice(visit)).toBe(true)
        await visit.getByRole('button', { name: form.send }).click()
        await expect(visit.getByRole('status')).toHaveText(form.sent)

        // The admin reads the request as text, answers it outside the service, and deletes it
        await page.goto(`/${language}/admin/plans`)
        const requests = page.getByRole('region', { name: words.AdminPlans.requests.title })
        await expect(requests.getByText(sender, { exact: false }).first()).toBeVisible()
        await expect(requests.getByText(`${sender} <b>please</b>`, { exact: false })).toBeVisible()
        await requests
          .getByRole('button', { name: words.AdminPlans.requests.deleteFor.replace('{name}', sender) })
          .click()
        await expect(requests.getByText(sender, { exact: false })).toHaveCount(0)
      } finally {
        await page.request.put('/api/admin/plans/custom', { data: { name: 'Contact sales', visible: false } })
        const waiting = (await (await page.request.get('/api/admin/sales-requests')).json()) as {
          requests: { id: string; name: string }[]
        }
        for (const { id, name } of waiting.requests) {
          if (name === sender) await page.request.delete(`/api/admin/sales-requests/${id}`)
        }
      }
      await page.goto(`/${language}/plans`)
      await expect(card()).toHaveCount(0)
    })

    test('saves the limits of a plan from this page, and puts them back', async ({ page }) => {
      await adminOf(page, language, ['plans.manage'])
      await page.goto(`/${language}/admin/plans`)
      const plus = page.getByRole('region', { name: 'Plus' })
      const limits = (await (await page.request.get('/api/admin/plans')).json()) as {
        plans: { id: string; limits: object }[]
      }
      const original = limits.plans.find(({ id }) => id === 'plus')?.limits ?? {}

      try {
        await plus.getByRole('textbox', { name: words.AdminDefaults.plans.fields.bots }).fill('7')
        await plus.getByRole('button', { name: words.AdminDefaults.plans.save.replace('{name}', 'Plus') }).click()
        await expect(plus.getByRole('status').filter({ hasText: /Plus/ })).toBeVisible()

        const now = (await (await page.request.get('/api/plans')).json()) as {
          plans: { id: string; limits: { bots: number } }[]
        }
        expect(now.plans.find(({ id }) => id === 'plus')?.limits.bots).toBe(7)
      } finally {
        await page.request.put('/api/admin/plans/plus/limits', { data: original })
      }
    })

    test('is not found for an admin without plans.manage, whom the API refuses too', async ({ page }) => {
      await adminOf(page, language, ['defaults.manage'])

      await page.goto(`/${language}/admin/plans`)

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(words.NotFound.title)
      expect((await page.request.get('/api/admin/plans')).status()).toBe(403)
      expect(
        (await page.request.put('/api/admin/plans/plus/prices', { data: { monthCents: 1, yearCents: 1 } })).status()
      ).toBe(403)
    })
  })
}
