import { expect, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'

// The switch of buying and the checkout (task 17.3), in Ukrainian and English, on the desktop and on the phone: closed by default, where the checkout
// says that payments come later and offers no payment; opened to everyone from the admin area, where a signed-in buyer chooses a period and is sent
// towards the gateway; and the trial of Pro (task 17.4): none begins while buying is closed, and one is begun by a press once it is open, for the days an admin set. With no gateway (CI) the gateway's refusal is what the buyer sees; with the key of Creem's test store (the owner's
// machine) the buyer reaches the gateway's page, where the spec stops: the payments themselves are tried on production (17.15, 17.13). The switch is the service's one state, which every checkout reads, so this spec runs alone, one test
// after another, and puts the switch back to closed.

test.describe.configure({ mode: 'serial' })

/**
 * Whether the API of this run sells through Creem's test store: only on the owner's machine, with the key of the test store in the environment
 * (`CREEM_TEST_API_KEY`, see `apps/api/test/e2e/support/backend.mjs`); CI has no key and checks the refusal of a service with no gateway instead.
 */
const TEST_STORE = (process.env['CREEM_TEST_API_KEY'] ?? '') !== ''

const LANGUAGES = ['uk', 'en'] as const satisfies readonly AccountLanguage[]

for (const language of LANGUAGES) {
  const words = messages[language]

  test.describe(`the switch of buying and the checkout in ${language}`, () => {
    test('is closed by default: the checkout says that payments come later, names where none is taken, and offers no payment', async ({
      page
    }) => {
      await signedInAccount(page, language)
      await page.goto(`/${language}/checkout?plan=plus`)

      await expect(page.getByRole('status')).toContainText(words.Checkout.later.slice(0, 20))
      await expect(page.getByRole('button', { name: words.Checkout.pay })).toHaveCount(0)
      await page.getByText(words.Checkout.unpaidTitle).click()
      await expect(page.getByTestId('unpaid-regions')).toContainText(words.Checkout.regions['UA-43'])
      expect(await fitsDevice(page)).toBe(true)
    })

    test('is opened to everyone by an admin, when a signed-in buyer chooses a period and goes to pay; then closed again', async ({
      page
    }) => {
      await adminOf(page, language, ['buying.manage'])
      await page.goto(`/${language}/admin/buying`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(words.Admin.buyingPage.title)
      await expect(page.getByTestId('buying-now')).toHaveText(words.AdminBuying.now.closed)

      await page.getByRole('radio', { name: words.AdminBuying.positions.everyone.name }).check()
      await page
        .getByRole('region', { name: words.AdminBuying.title })
        .getByRole('button', { name: words.AdminBuying.save })
        .click()
      await expect(page.getByTestId('buying-now')).toHaveText(words.AdminBuying.now.everyone)
      expect(await fitsDevice(page)).toBe(true)

      try {
        await page.goto(`/${language}/checkout?plan=pro`)
        await expect(page.getByRole('status')).toHaveCount(0)
        await page.getByRole('radio', { name: new RegExp(words.Checkout.year.split('{')[0] ?? '') }).check()
        await page.getByRole('button', { name: words.Checkout.pay }).click()
        if (TEST_STORE) {
          // Creem's test store: the buyer is sent to the gateway's own page, and the spec stops there; no card is ever typed on it
          await page.waitForURL(/^https:\/\/([a-z-]+\.)?creem\.io\//)
        } else {
          // No gateway is set for these tests: the refusal is said, and nothing changed
          await expect(page.getByRole('alert').filter({ hasText: words.Errors.gatewayRefused })).toBeVisible()
        }
        if (!TEST_STORE) expect(await fitsDevice(page)).toBe(true)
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

    test('begins no trial while buying is closed, and one by a press once it is open, for the days an admin set; then closed again', async ({
      page
    }) => {
      await adminOf(page, language, ['buying.manage'])
      const trial = words.Plans.trial
      try {
        await page.goto(`/${language}/plans`)
        await expect(page.getByTestId('trial-closed')).toContainText(trial.closed.split('{')[0] ?? '')
        expect((await page.request.post('/api/billing/trial')).status()).toBe(403)
        expect(await fitsDevice(page)).toBe(true)

        // An admin opens buying and sets three days
        await page.goto(`/${language}/admin/buying`)
        await page.getByRole('radio', { name: words.AdminBuying.positions.everyone.name }).check()
        await page
          .getByRole('region', { name: words.AdminBuying.title })
          .getByRole('button', { name: words.AdminBuying.save })
          .click()
        await expect(page.getByTestId('buying-now')).toHaveText(words.AdminBuying.now.everyone)
        await page.getByLabel(words.AdminBuying.trial.days).fill('3')
        await page
          .getByRole('region', { name: words.AdminBuying.trial.title })
          .getByRole('button', { name: words.AdminBuying.trial.save })
          .click()
        await expect(page.getByTestId('trial-changed')).toContainText(/\b3\b/)
        expect(await fitsDevice(page)).toBe(true)

        // A person presses, and the trial runs to its end
        await page.goto(`/${language}/plans`)
        await expect(
          page.getByRole('heading', { level: 2, name: new RegExp(trial.availableTitle.split('{')[0] ?? '') })
        ).toBeVisible()
        await page.getByRole('button', { name: trial.start }).click()
        await expect(page.getByTestId('trial-running')).toBeVisible()
        await expect(page.getByRole('button', { name: trial.start })).toHaveCount(0)
        expect(await fitsDevice(page)).toBe(true)
        // One trial for an account, and it goes on when buying is closed again
        expect((await page.request.post('/api/billing/trial')).status()).toBe(409)
      } finally {
        await page.goto(`/${language}/admin/buying`)
        await page.getByLabel(words.AdminBuying.trial.days).fill('7')
        await page
          .getByRole('region', { name: words.AdminBuying.trial.title })
          .getByRole('button', { name: words.AdminBuying.trial.save })
          .click()
        await expect(page.getByTestId('trial-changed')).toBeVisible()
        await page.getByRole('radio', { name: words.AdminBuying.positions.closed.name }).check()
        await page
          .getByRole('region', { name: words.AdminBuying.title })
          .getByRole('button', { name: words.AdminBuying.save })
          .click()
        await expect(page.getByTestId('buying-now')).toHaveText(words.AdminBuying.now.closed)
      }
      await page.goto(`/${language}/plans`)
      await expect(page.getByTestId('trial-running')).toBeVisible()
    })

    test('is not there for an admin without buying.manage', async ({ page }) => {
      await adminOf(page, language, ['plans.manage'])

      const answer = await page.goto(`/${language}/admin/buying`)

      expect(answer?.status()).toBe(404)
      expect(
        (await page.request.put('/api/admin/billing/buying', { data: { position: 'everyone', tagId: null } })).status()
      ).toBe(403)
    })
  })
}
