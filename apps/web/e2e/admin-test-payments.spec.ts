import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'

// The page of test payments (task 17.15), in Ukrainian and English, on the desktop and on the phone: an admin with `billing.test` buys a test plan
// while buying is closed, pays it on the stand-in of the gateway's test store (the backend's, with no field of a card), comes back and sees it,
// makes it bigger, sends a failed renewal, and ends the test at one press, back on the Free plan. An admin without the permission finds no page,
// and the API answers them "not found". The test plan is the admin's own account's alone, so the spec runs beside the others.

const LANGUAGES = ['uk', 'en'] as const satisfies readonly AccountLanguage[]

/** A text of the messages with its placeholders filled. */
const fill = (text: string, values: Readonly<Record<string, string>>): string =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole)

/** Reads the page again until the test store's payment has been handled: the event is handled just after the store is answered. */
async function readUntilHeld(page: Page, readAgain: string): Promise<void> {
  await expect(async () => {
    await page.getByRole('button', { name: readAgain }).click()
    await expect(page.getByTestId('test-subscription')).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 15_000 })
}

for (const language of LANGUAGES) {
  const words = messages[language].AdminTestPayments
  const pro = words.plans.pro
  const monthly = fill(words.offer.month, { plan: pro })
  const yearly = fill(words.offer.year, { plan: pro })

  test.describe(`the page of test payments in ${language}`, () => {
    test('buys a test plan while buying is closed, makes it bigger, fails its renewal and ends it at one press', async ({
      page
    }) => {
      await adminOf(page, language, ['billing.test'])
      await page.goto(`/${language}/admin/test-payments`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(messages[language].Admin.testPaymentsPage.title)
      await expect(page.getByTestId('test-mode')).toContainText(words.testMode)
      await expect(page.getByTestId('test-plan-now')).toHaveText(fill(words.planNow, { plan: words.plans.free }))
      expect(await fitsDevice(page)).toBe(true)

      // Bought and paid on the stand-in of the test store, which has no field of a card
      await page.getByRole('button', { name: fill(words.buy, { offer: monthly }) }).click()
      await page.waitForURL(/\/checkout\//)
      await page.getByRole('button', { name: 'Pay' }).click()
      await page.waitForURL(/\/admin\/test-payments\?checkout=done/)
      await expect(page.getByTestId('test-mode')).toBeVisible()
      await readUntilHeld(page, words.refresh)
      await expect(page.getByTestId('test-subscription')).toContainText(monthly)
      await expect(page.getByTestId('test-plan-now')).toHaveText(fill(words.planNow, { plan: pro }))
      await expect(page.getByTestId('test-plan-after')).toHaveText(fill(words.planAfter, { plan: words.plans.free }))
      await expect(page.getByTestId('test-lower-after')).toBeVisible()
      await expect(page.getByTestId('test-events')).toContainText('checkout.completed')
      expect(await fitsDevice(page)).toBe(true)

      // A bigger period begins at once, by the card of the cabinet (17.7), which says what is charged before the press
      const change = messages[language].Billing.change
      await page
        .getByRole('radio', { name: new RegExp(`^${pro}: `) })
        .last()
        .check()
      await expect(page.getByTestId('change-terms')).toBeVisible()
      await page.getByRole('button', { name: change.submit }).click()
      await expect(page.getByTestId('test-subscription')).toContainText(yearly)

      // What a test card cannot bring: a failed renewal, through the handling of a webhook, marked as made here
      await page.getByRole('button', { name: words.send.failed }).click()
      await expect(page.getByTestId('test-subscription-state')).toHaveText(words.state.pastDue)
      await expect(page.getByTestId('test-events')).toContainText(words.madeHere)
      await expect(page.getByTestId('test-plan-now')).toHaveText(fill(words.planNow, { plan: pro }))

      // One press, and the account is back on the plan it held without the test
      await page.getByRole('button', { name: words.end }).click()
      await expect(page.getByTestId('test-subscription')).toHaveCount(0)
      await expect(page.getByTestId('test-plan-now')).toHaveText(fill(words.planNow, { plan: words.plans.free }))
      expect(await fitsDevice(page)).toBe(true)
    })

    test('is not there for an admin without billing.test, and the API answers not found', async ({ page }) => {
      await adminOf(page, language, ['buying.manage'])

      const answer = await page.goto(`/${language}/admin/test-payments`)

      expect(answer?.status()).toBe(404)
      expect((await page.request.get('/api/admin/billing/test')).status()).toBe(404)
      expect(
        (
          await page.request.post('/api/admin/billing/test/checkout', {
            data: { planId: 'pro', period: 'month', offer: null }
          })
        ).status()
      ).toBe(404)
    })
  })
}
