import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'
import { ADMIN_URL } from './support/ports'

// Billing in the cabinet (task 17.7), in Ukrainian and English, on the desktop and on the phone: the plan, the next payment, the change of the plan with what
// it charges said before the press, a smaller plan that waits and is taken back, the cancellation in two presses, and the way to the customer's page at the
// gateway. A subscription is brought in as Creem would bring it, by a signed event that the backend makes and posts to the API's webhook, and the API then
// calls the stand-in of Creem's live store for the change and the cancellation (`apps/api/test/e2e/support/creem-stand-in.mjs`). Nobody types a card, as the
// gateway's own page is never loaded: what is left to the test payments on production (17.15) is the gateway's own behaviour, named in the log of 17.7.
// The switch of buying is the service's one state, so this spec runs alone, one test after another, and puts the switch back to closed.

test.describe.configure({ mode: 'serial' })

const LANGUAGES = ['uk', 'en'] as const satisfies readonly AccountLanguage[]

/** The account buys a plan at the gateway, as a buyer would; a signed event makes its subscription. */
async function subscribe(page: Page, email: string, plan: 'plus' | 'pro', period: 'month' | 'year'): Promise<void> {
  const answer = await page.request.post(
    `${ADMIN_URL}/?creemSubscribe=${encodeURIComponent(email)}&plan=${plan}&period=${period}`
  )
  expect(answer.status()).toBe(200)
}

const subscriptionOf = async (page: Page): Promise<{ planId: string; state: string; next: unknown } | null> =>
  ((await (await page.request.get('/api/billing/subscription')).json()) as { subscription: never }).subscription

for (const language of LANGUAGES) {
  const words = messages[language]
  const names = words.Landing.plans
  /** The radio of a plan and a period, by the name it has: the plan's, then its price. */
  const choice = (page: Page, plan: 'plus' | 'pro', price: string): ReturnType<Page['getByRole']> =>
    page.getByRole('radio', { name: new RegExp(`^${names[plan].title}: \\$${price} `) })

  test.describe(`billing in the cabinet in ${language}`, () => {
    test('with no subscription says where the plan is from and offers nothing to buy while buying is closed', async ({
      page
    }) => {
      await signedInAccount(page, language)

      await page.goto(`/${language}/app/settings`)
      await page.getByRole('link', { name: words.Settings.billing.link }).click()

      await expect(page).toHaveURL(new RegExp(`/${language}/app/settings/billing$`))
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(words.Billing.title)
      await expect(page.getByTestId('current-plan')).toHaveText(words.Billing.plan.free)
      await expect(page.getByText(words.Billing.plan.buyingClosed)).toBeVisible()
      await expect(page.getByRole('link', { name: words.Billing.plan.seePlans })).toHaveCount(0)
      await expect(page.getByTestId('cancel-question')).toHaveCount(0)
      expect(await fitsDevice(page)).toBe(true)
    })

    test('shows the plan and the next payment, takes a smaller plan for the end of the period and takes it back; a bigger one is not offered while buying is closed', async ({
      page
    }) => {
      const { email } = await signedInAccount(page, language)
      await subscribe(page, email, 'pro', 'month')

      await page.goto(`/${language}/app/settings/billing`)
      await expect(page.getByTestId('current-plan')).toContainText('$7')
      await expect(page.getByTestId('next-payment')).toContainText('$7')
      // Buying is closed: the smaller plans are offered, the bigger ones are not
      await expect(choice(page, 'pro', '42')).toHaveCount(0)
      await expect(choice(page, 'plus', '3')).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)

      await choice(page, 'plus', '3').check()
      await expect(page.getByTestId('change-terms')).toContainText('$3')
      expect(await subscriptionOf(page)).toMatchObject({ planId: 'pro', next: null })
      await page.getByRole('button', { name: words.Billing.change.submit }).click()

      // The change waits: the plan stays, the page says when it changes and what is paid then
      await expect(page.getByTestId('waiting-change')).toBeVisible()
      expect(await subscriptionOf(page)).toMatchObject({ planId: 'pro', next: { planId: 'plus' } })
      await expect(page.getByTestId('current-plan')).toContainText('$7')
      expect(await fitsDevice(page)).toBe(true)

      await page.getByRole('button', { name: words.Billing.change.takeBack }).click()
      await expect(page.getByTestId('waiting-change')).toHaveCount(0)
      expect(await subscriptionOf(page)).toMatchObject({ planId: 'pro', next: null })
    })

    test('cancels in two presses that name the day the plan ends, with buying closed, and then offers no cancellation', async ({
      page
    }) => {
      const { email } = await signedInAccount(page, language)
      await subscribe(page, email, 'plus', 'month')
      await page.goto(`/${language}/app/settings/billing`)

      await page.getByRole('button', { name: words.Billing.cancel.ask }).click()
      await expect(page.getByTestId('cancel-question')).toContainText(names.plus.title)
      // The first press does nothing but ask
      expect(await subscriptionOf(page)).toMatchObject({ planId: 'plus', state: 'active' })
      expect(await fitsDevice(page)).toBe(true)
      await page.getByRole('button', { name: words.Billing.cancel.keep }).click()
      await expect(page.getByTestId('cancel-question')).toHaveCount(0)

      await page.getByRole('button', { name: words.Billing.cancel.ask }).click()
      await page.getByRole('button', { name: words.Billing.cancel.confirm }).click()

      await expect(page.getByTestId('ending')).toBeVisible()
      await expect(page.getByRole('button', { name: words.Billing.cancel.ask })).toHaveCount(0)
      await expect(page.getByText(words.Billing.change.notNow)).toBeVisible()
      expect(await subscriptionOf(page)).toMatchObject({ planId: 'plus', state: 'ending' })
      expect(await fitsDevice(page)).toBe(true)
    })

    test('opens the customer’s page at the gateway for the card and the invoices', async ({ page }) => {
      const { email } = await signedInAccount(page, language)
      await subscribe(page, email, 'plus', 'year')
      await page.route(/^https:\/\/([a-z-]+\.)?creem\.io\//, (route) => route.fulfill({ body: 'the gateway' }))
      await page.goto(`/${language}/app/settings/billing`)

      await page.getByRole('button', { name: words.Billing.customerPage.open }).click()

      // The live store's customer page (the stand-in gives Creem's address of it, as the live store does)
      await page.waitForURL(/^https:\/\/([a-z-]+\.)?creem\.io\/my-orders\//)
    })

    test('changes to a bigger plan at once once buying is open, after saying what is charged now and from the next period; then buying is closed again', async ({
      page
    }) => {
      // The admin is the buyer too: the switch is opened from the admin area, and the account that opened it buys
      const { email } = await adminOf(page, language, ['buying.manage'])
      await page.goto(`/${language}/admin/buying`)
      await page.getByRole('radio', { name: words.AdminBuying.positions.everyone.name }).check()
      await page
        .getByRole('region', { name: words.AdminBuying.title })
        .getByRole('button', { name: words.AdminBuying.save })
        .click()
      await expect(page.getByTestId('buying-now')).toHaveText(words.AdminBuying.now.everyone)
      try {
        await subscribe(page, email, 'plus', 'month')
        await page.goto(`/${language}/app/settings/billing`)

        await choice(page, 'pro', '7').check()
        await expect(page.getByTestId('change-terms')).toContainText('$7')
        expect(await subscriptionOf(page)).toMatchObject({ planId: 'plus' })
        expect(await fitsDevice(page)).toBe(true)
        await page.getByRole('button', { name: words.Billing.change.submit }).click()

        await expect(page.getByTestId('current-plan')).toContainText('$7')
        await expect(page.getByTestId('waiting-change')).toHaveCount(0)
        expect(await subscriptionOf(page)).toMatchObject({ planId: 'pro', next: null })
      } finally {
        await page.goto(`/${language}/admin/buying`)
        await page.getByRole('radio', { name: words.AdminBuying.positions.closed.name }).check()
        await page
          .getByRole('region', { name: words.AdminBuying.title })
          .getByRole('button', { name: words.AdminBuying.save })
          .click()
        await expect(page.getByTestId('buying-now')).toHaveText(words.AdminBuying.now.closed)
      }
    })
  })
}
