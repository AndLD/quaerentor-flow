import { expect, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, signedInAccount } from './support/account'
import { noOverflow } from './support/bots'

// The payments on production with buying closed (task 17.14): the prices are shown in every language of the website, and no way to a checkout exists,
// by the pages or by the API, while buying is closed (its default: the specs that open the switch run in their own chain, after this one). The backend
// is started with the stand-ins of both stores of the gateway, as production is started with the test store's settings alone, so what is proved here
// is that a configured gateway sells nothing while the switch is closed; with no store set at all, it is the API's own test (payments-deployed).

const LANGUAGES = ['uk', 'en', 'ru', 'fr', 'de', 'pl'] as const satisfies readonly AccountLanguage[]

for (const language of LANGUAGES) {
  const words = messages[language]

  test.describe(`the prices and the closed checkout in ${language}`, () => {
    test('the plans page shows the prices of the paid plans and no button to pay', async ({ page }) => {
      await page.goto(`/${language}/plans`)

      await expect(page.getByRole('heading', { level: 2 })).toHaveCount(3)
      await expect(page.getByTestId('plan-price')).toHaveCount(2)
      for (const price of await page.getByTestId('plan-price').all()) await expect(price).toContainText(/\d/)
      await expect(page.getByRole('button', { name: words.Checkout.pay })).toHaveCount(0)
      await noOverflow(page)
    })

    test('the checkout of a signed-in buyer says that payments come later and offers no payment', async ({ page }) => {
      await signedInAccount(page, language)
      await page.goto(`/${language}/checkout?plan=plus`)

      await expect(page.getByRole('status')).toContainText(words.Checkout.later.slice(0, 20))
      await expect(page.getByRole('button', { name: words.Checkout.pay })).toHaveCount(0)
      await expect(page.getByRole('link', { name: words.Checkout.pay })).toHaveCount(0)
      await noOverflow(page)
    })
  })
}

test.describe('the API with buying closed', () => {
  test('refuses a checkout and a bigger plan, and says that buying is not open', async ({ page }) => {
    await signedInAccount(page, 'en')

    const status = (await (await page.request.get('/api/billing/buying')).json()) as { open: boolean }
    const checkout = await page.request.post('/api/billing/checkout', { data: { planId: 'pro', period: 'year' } })
    const trial = await page.request.post('/api/billing/trial')

    expect(status.open).toBe(false)
    expect(checkout.status()).toBe(403)
    expect(await checkout.json()).toMatchObject({ code: 'buying_closed' })
    expect(trial.status()).toBe(403)
    expect(await trial.json()).toMatchObject({ code: 'buying_closed' })
    expect((await page.request.get('/api/plans')).ok()).toBe(true)
  })

  test('refuses what the gateway did not sign, at the address of each store', async ({ request }) => {
    for (const path of ['/api/billing/webhook', '/api/billing/webhook/test']) {
      const unsigned = await request.post(path, { data: '{"id":"evt_none","eventType":"subscription.paid"}' })
      const wrong = await request.post(path, {
        data: '{"id":"evt_none","eventType":"subscription.paid"}',
        headers: { 'creem-signature': 'c'.repeat(64) }
      })

      expect(unsigned.status(), path).toBe(401)
      expect(wrong.status(), path).toBe(401)
    }
  })
})
