import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'
import { ADMIN_URL } from './support/ports'

// What a user is told of their paid plan, and the admins' page of the subscriptions and the payments with the comparison with the gateway (task 17.8), in Ukrainian and English, on the desktop
// and on the phone. A subscription is brought in as Creem would bring it, by a signed event that the backend makes and posts to the API's webhook, and what
// happens next to it (a failed renewal, a renewal, an end) the same way (`creemHappen`); the stand-in of Creem's API answers for the rest. The specs' gateway is the
// stand-in of the live store, so the subscriptions here are live ones and the test store has none of them. Nobody types a card: the service holds none.

test.describe.configure({ mode: 'serial' })

const LANGUAGES = ['uk', 'en'] as const satisfies readonly AccountLanguage[]

/** The account buys a plan at the gateway, as a buyer would; the answer is the subscription's id there. */
async function subscribe(page: Page, email: string): Promise<string> {
  const answer = await page.request.post(
    `${ADMIN_URL}/?creemSubscribe=${encodeURIComponent(email)}&plan=plus&period=month`
  )
  expect(answer.status()).toBe(200)
  return ((await answer.json()) as { id: string }).id
}

/** What happens next at the gateway to a subscription, as the event that the gateway sends. */
async function happen(page: Page, subscriptionId: string, event: string): Promise<void> {
  const answer = await page.request.post(
    `${ADMIN_URL}/?creemHappen=${encodeURIComponent(subscriptionId)}&event=${encodeURIComponent(event)}`
  )
  expect(answer.status()).toBe(204)
}

/** The kinds of the notices of billing that a person has, the newest first. */
async function billingNotices(page: Page): Promise<string[]> {
  const list = (await (await page.request.post('/api/notifications/search', { data: {} })).json()) as {
    items: { kind: string }[]
  }
  return list.items
    .map(({ kind }) => kind)
    .filter((kind) => /^account\.(payment_failed|plan_renewed|plan_ended)$/.test(kind))
}

for (const language of LANGUAGES) {
  const words = messages[language]
  const told = words.Notifications
  const page_ = words.AdminBilling

  test.describe(`the notices of billing and the page Billing in ${language}`, () => {
    test('tells the user of a failed renewal once, with the way to change the card, then of the renewal and of the end', async ({
      page
    }) => {
      const { email } = await signedInAccount(page, language)
      const id = await subscribe(page, email)
      expect(await billingNotices(page)).toEqual([])

      // The gateway tries again and again: the user is told once
      await happen(page, id, 'subscription.past_due')
      await happen(page, id, 'subscription.past_due')
      expect(await billingNotices(page)).toEqual(['account.payment_failed'])
      await page.goto(`/${language}/app`)
      await page.getByRole('button', { name: new RegExp(`^${told.title}`) }).click()
      await expect(page.getByText(told.kinds.account.payment_failed).first()).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)

      // The link leads to the page where the customer's page at the gateway replaces the card
      await page.getByRole('link', { name: told.billing.changeCard }).first().click()
      await expect(page).toHaveURL(new RegExp(`/${language}/app/settings/billing$`))
      await expect(page.getByTestId('past-due')).toBeVisible()

      await happen(page, id, 'subscription.paid')
      expect(await billingNotices(page)).toEqual(['account.plan_renewed', 'account.payment_failed'])

      await happen(page, id, 'subscription.canceled')
      expect(await billingNotices(page)).toEqual([
        'account.plan_ended',
        'account.plan_renewed',
        'account.payment_failed'
      ])
      await page.goto(`/${language}/app`)
      await page.getByRole('button', { name: new RegExp(`^${told.title}`) }).click()
      await expect(page.getByText(told.kinds.account.plan_ended).first()).toBeVisible()
      await expect(page.getByText(told.billing.ended.other).first()).toBeVisible()
    })

    test('shows an admin the subscriptions of one mode at a time, and one user’s billing with its events and no card', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['billing.view', 'buying.manage'])
      const userPage = await (await browser.newContext()).newPage()
      const person = await signedInAccount(userPage, language)
      await subscribe(userPage, person.email)

      await page.goto(`/${language}/admin/billing`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(page_.title)
      // The live ones first
      await expect(page.getByTestId('billing-mode-note')).toHaveText(page_.modeNote.live)
      // The totals of the live mode are at the top, each with what it counts, and an invoice and a refund are said to be made at the gateway
      await expect(page.getByTestId('total-payingUsers')).toContainText(page_.totals.payingUsers.counts)
      await expect(page.getByTestId('total-monthlyIncome')).toContainText(page_.totals.monthlyIncome.counts)
      await expect(page.getByTestId('total-failedOpen')).toContainText(page_.totals.failedOpen.counts)
      await expect(page.getByText(page_.gatewayNote)).toBeVisible()

      await page.getByLabel(page_.userLabel, { exact: true }).fill(person.email)
      await page.getByRole('button', { name: page_.search }).click()
      const table = page.getByRole('table', { name: page_.table.replace('{mode}', page_.modes.live) })
      await expect(table.getByRole('rowheader', { name: person.email })).toBeVisible()
      await expect(table.getByText(page_.states.active).first()).toBeVisible()
      await expect(table.locator('[data-mode="live"]').first()).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)

      await table.getByRole('button', { name: page_.open }).click()
      const user = page.getByTestId('billing-user')
      await expect(user).toBeVisible()
      // The live and the test ones are in sections of their own: the person's subscription is a live one, and the test store has none of theirs
      await expect(page.getByTestId('billing-test')).toContainText(page_.user.noSubscriptions)
      await expect(page.getByTestId('billing-live').getByText(page_.event.kinds.paid)).toBeVisible()
      await expect(user).not.toContainText(/card|secret|whsec/i)
      expect(await fitsDevice(page)).toBe(true)

      // The comparison with the gateway (task 17.12): the same read as the daily pass, for this user, and its numbers alone
      await page.getByRole('button', { name: page_.comparison.run }).click()
      await expect(page.getByTestId('comparison-report')).toBeVisible()
      await expect(page.locator('p[role="alert"]')).toHaveCount(0)
      expect(await fitsDevice(page)).toBe(true)

      // The test ones are apart: the test mode lists none of the person's, and says which mode it shows
      await page.getByRole('button', { name: page_.modes.test, exact: true }).click()
      await expect(page.getByTestId('billing-mode-note')).toHaveText(page_.modeNote.test)
      await expect(page.getByText(page_.none)).toBeVisible()
      await page.getByRole('button', { name: page_.modes.live, exact: true }).click()

      // The payments: the first payment of the person, at what the gateway says it charged
      await page.getByRole('button', { name: page_.tabs.payments, exact: true }).click()
      await page.getByLabel(page_.userLabel, { exact: true }).fill(person.email)
      await page.getByRole('button', { name: page_.search }).click()
      const payments = page.getByRole('table', { name: page_.payments.table.replace('{mode}', page_.modes.live) })
      await expect(payments.getByRole('rowheader').first()).toBeVisible()
      await expect(payments.getByText(page_.payments.reasons.first).first()).toBeVisible()
      await expect(payments.getByText(page_.payments.results.paid).first()).toBeVisible()
      await expect(payments.getByText('$3').first()).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)
      await userPage.context().close()
    })

    test('is reached from the page of a user, filtered to their rows, with the way back', async ({ browser, page }) => {
      await adminOf(page, language, ['users.view', 'billing.view'])
      const userPage = await (await browser.newContext()).newPage()
      const person = await signedInAccount(userPage, language)
      await subscribe(userPage, person.email)
      const users = words.AdminUsers

      await page.goto(`/${language}/admin/users`)
      await page.getByLabel(users.searchLabel).fill(person.email)
      await page.getByRole('button', { name: users.search }).click()
      await page.getByRole('link', { name: person.email }).click()
      await page.getByRole('link', { name: users.billingLink }).click()

      await expect(page).toHaveURL(new RegExp(`/${language}/admin/billing\\?user=`))
      await expect(page.getByLabel(page_.userLabel, { exact: true })).not.toHaveValue('')
      await page.getByRole('link', { name: page_.backToUser }).click()
      await expect(page).toHaveURL(new RegExp(`/${language}/admin/users/`))
      await userPage.context().close()
    })

    test('is not there for an admin without billing.view, and the API refuses', async ({ page }) => {
      await adminOf(page, language, ['buying.manage'])

      const answer = await page.goto(`/${language}/admin/billing`)

      expect(answer?.status()).toBe(404)
      expect((await page.request.post('/api/admin/billing/search', { data: { mode: 'test' } })).status()).toBe(403)
      expect((await page.request.post('/api/admin/billing/payments/search', { data: { mode: 'test' } })).status()).toBe(
        403
      )
      expect((await page.request.get('/api/admin/billing/totals')).status()).toBe(403)
    })
  })
}
