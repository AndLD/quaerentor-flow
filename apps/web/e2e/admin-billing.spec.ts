import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'
import { ADMIN_URL } from './support/ports'

// What a user is told of their paid plan, and the admins' page of the subscriptions and the payments (task 17.8), in Ukrainian and English, on the desktop
// and on the phone. A subscription is brought in as Creem would bring it, by a signed event that the backend makes and posts to the API's webhook, and what
// happens next to it (a failed renewal, a renewal, an end) the same way (`creemHappen`); the stand-in of Creem's API answers for the rest. The gateway is in
// its test mode, so every subscription here is a test one and the list of the live ones is empty. Nobody types a card: the service holds none.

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
      await adminOf(page, language, ['billing.view'])
      const userPage = await (await browser.newContext()).newPage()
      const person = await signedInAccount(userPage, language)
      await subscribe(userPage, person.email)

      await page.goto(`/${language}/admin/billing`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(page_.title)
      // The live ones first: the gateway is in its test mode, so none is live
      await expect(page.getByTestId('billing-mode-note')).toHaveText(page_.modeNote.live)
      await expect(page.getByText(page_.none)).toBeVisible()

      await page.getByRole('button', { name: page_.modes.test, exact: true }).click()
      await expect(page.getByTestId('billing-mode-note')).toHaveText(page_.modeNote.test)
      await page.getByLabel(page_.emailLabel).fill(person.email)
      await page.getByRole('button', { name: page_.search }).click()
      const table = page.getByRole('table', { name: page_.table.replace('{mode}', page_.modes.test) })
      await expect(table.getByRole('rowheader', { name: person.email })).toBeVisible()
      await expect(table.getByText(page_.states.active).first()).toBeVisible()
      await expect(table.locator('[data-mode="test"]').first()).toBeVisible()
      expect(await fitsDevice(page)).toBe(true)

      await table.getByRole('button', { name: page_.open }).click()
      const user = page.getByTestId('billing-user')
      await expect(user).toBeVisible()
      // The live and the test ones are in sections of their own
      await expect(page.getByTestId('billing-live')).toContainText(page_.user.noSubscriptions)
      await expect(page.getByTestId('billing-test').getByText(page_.event.kinds.paid)).toBeVisible()
      await expect(user).not.toContainText(/card|secret|whsec/i)
      expect(await fitsDevice(page)).toBe(true)
      await userPage.context().close()
    })

    test('is not there for an admin without billing.view, and the API refuses', async ({ page }) => {
      await adminOf(page, language, ['buying.manage'])

      const answer = await page.goto(`/${language}/admin/billing`)

      expect(answer?.status()).toBe(404)
      expect((await page.request.post('/api/admin/billing/search', { data: { mode: 'test' } })).status()).toBe(403)
    })
  })
}
