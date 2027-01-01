import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'

// The promo codes (task 17.5), in Ukrainian and English, on the desktop and on the phone: an admin makes a code and switches it off and on; with buying
// open, a signed-in buyer enters it on the checkout, is told the price that follows before anything is paid, and is sent to the gateway's page (the
// stand-in of Creem's API of the specs, or the owner's test store), where the spec stops: no card is ever typed. The switch of buying is the service's one
// state, so this
// spec runs alone after the one of the switch, one test after another, and puts the switch back to closed.

test.describe.configure({ mode: 'serial' })

const LANGUAGES = ['uk', 'en'] as const satisfies readonly AccountLanguage[]

for (const language of LANGUAGES) {
  const words = messages[language]
  const code = `E2E${randomUUID().slice(0, 8).toUpperCase()}`

  test.describe(`the promo codes in ${language}`, () => {
    test('are made by an admin, listed with their rule and state, and switched off and on', async ({ page }) => {
      await adminOf(page, language, ['promos.manage'])
      await page.goto(`/${language}/admin/promo-codes`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(words.Admin.promoCodesPage.title)
      await expect(page.getByText(words.AdminPromoCodes.lowest.split('{')[0] ?? '').first()).toBeVisible()

      await page.getByRole('textbox', { name: new RegExp(`^${words.AdminPromoCodes.code}`) }).fill(code.toLowerCase())
      await page
        .getByRole('textbox', { name: new RegExp(`^${words.AdminPromoCodes.valuePercent.split(' (')[0] ?? ''}`) })
        .fill('50')
      await page.getByRole('button', { name: words.AdminPromoCodes.create, exact: true }).click()

      const row = page.getByTestId(`promo-${code}`)
      await expect(row).toBeVisible()
      await expect(page.getByTestId(`promo-state-${code}`)).toHaveText(words.AdminPromoCodes.states.active)
      expect(await fitsDevice(page)).toBe(true)

      await row.getByRole('button', { name: words.AdminPromoCodes.switchOff }).click()
      await expect(page.getByTestId(`promo-state-${code}`)).toHaveText(words.AdminPromoCodes.states.disabled)
      await row.getByRole('button', { name: words.AdminPromoCodes.switchOn }).click()
      await expect(page.getByTestId(`promo-state-${code}`)).toHaveText(words.AdminPromoCodes.states.active)
    })

    test('are entered by a buyer on the checkout, which tells the price before the payment, and are sent towards the gateway', async ({
      page
    }) => {
      await adminOf(page, language, ['promos.manage', 'buying.manage'])
      const made = await page.request.post('/api/admin/promo-codes', {
        data: {
          code: `${code}B`,
          kind: 'percent',
          value: 50,
          span: 'first',
          payments: null,
          expiresAt: null,
          maxUses: null,
          note: 'end-to-end'
        }
      })
      expect(made.ok()).toBe(true)
      expect(
        (await page.request.put('/api/admin/billing/buying', { data: { position: 'everyone', tagId: null } })).ok()
      ).toBe(true)
      try {
        await page.request.delete('/api/session')
        await signedInAccount(page, language)
        await page.goto(`/${language}/checkout?plan=plus`)

        const field = page.getByRole('textbox', { name: words.Checkout.promoLabel })
        await field.fill('NOSUCHCODE')
        await page.getByRole('button', { name: words.Checkout.promoApply }).click()
        await expect(page.getByRole('alert').filter({ hasText: words.Errors.promoCodeInvalid })).toBeVisible()

        await field.fill(` ${code.toLowerCase()}b `)
        await page.getByRole('button', { name: words.Checkout.promoApply }).click()
        await expect(page.getByTestId('promo-applied')).toContainText(`${code}B`)
        await expect(page.getByTestId('promo-price')).toContainText('$1.50')
        expect(await fitsDevice(page)).toBe(true)

        // The gateway's own page is never loaded: the address is what counts (the stand-in of Creem's API, or the owner's test store, gives one of Creem's)
        await page.route(/^https:\/\/([a-z-]+\.)?creem\.io\//, (route) => route.fulfill({ body: 'the gateway' }))
        await page.getByRole('button', { name: words.Checkout.pay }).click()
        // The buyer is sent to the gateway's page with the discount of the code, and the spec stops there; no card is ever typed on it
        await page.waitForURL(/^https:\/\/([a-z-]+\.)?creem\.io\//)
      } finally {
        await page.request.delete('/api/session')
        await adminOf(page, language, ['buying.manage'])
        await page.goto(`/${language}/admin/buying`)
        await page.getByRole('radio', { name: words.AdminBuying.positions.closed.name }).check()
        await page
          .getByRole('region', { name: words.AdminBuying.title })
          .getByRole('button', { name: words.AdminBuying.save })
          .click()
        await expect(page.getByTestId('buying-now')).toHaveText(words.AdminBuying.now.closed)
      }
    })

    test('are not there for an admin without promos.manage', async ({ page }) => {
      await adminOf(page, language, ['buying.manage'])

      const answer = await page.goto(`/${language}/admin/promo-codes`)

      expect(answer?.status()).toBe(404)
      expect((await page.request.get('/api/admin/promo-codes')).status()).toBe(403)
    })
  })
}
