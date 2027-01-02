import { expect, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'

// The page Emails of the admin area (I-253), in the six languages, on the desktop and on the phone: the count of the month for `emails.view`, the kinds
// with the two switches for `emails.manage`, a switch that holds with its line of the audit log, and who may open the page. The specs share one API,
// so a spec leaves the switches as it found them.

const LANGUAGES = ['uk', 'en', 'ru', 'fr', 'de', 'pl'] as const satisfies readonly AccountLanguage[]

interface Kinds {
  readonly groups: readonly { readonly group: string; readonly enabled: boolean | null }[]
}

for (const language of LANGUAGES) {
  const words = messages[language]

  test.describe(`the emails of the admin area in ${language}`, () => {
    test('shows the count of the month and the switches, the emails to every user off and those to one person on, with nothing cut at the width of the device', async ({
      page
    }) => {
      await adminOf(page, language, ['emails.view', 'emails.manage'])
      await page.goto(`/${language}/admin/emails`)

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(words.Admin.emailsPage.title)
      await expect(page.getByRole('heading', { level: 2, name: words.AdminEmailSwitches.title })).toBeVisible()
      await expect(page.getByRole('heading', { level: 2, name: words.AdminEmailCount.title })).toBeVisible()
      await expect(page.getByTestId('email-group-everyone').getByRole('switch')).not.toBeChecked()
      await expect(page.getByTestId('email-group-one').getByRole('switch')).toBeChecked()
      await expect(page.getByTestId('email-group-always').getByRole('switch')).toHaveCount(0)
      await expect(page.getByTestId('email-price')).toBeVisible()
      await expect(page.getByTestId('email-warn-at')).toHaveText('3000')
      expect(await fitsDevice(page)).toBe(true)
    })

    test('switches the emails to every user on and off again, which the API holds and the audit log records', async ({
      page
    }) => {
      await adminOf(page, language, ['emails.view', 'emails.manage', 'audit.view'])
      await page.goto(`/${language}/admin/emails`)
      const box = page.getByTestId('email-group-everyone').getByRole('switch')

      await box.click()

      await expect(box).toBeChecked()
      const on = (await (await page.request.get('/api/admin/emails/kinds')).json()) as Kinds
      expect(on.groups.find(({ group }) => group === 'everyone')?.enabled).toBe(true)

      await box.click()
      await expect(box).not.toBeChecked()
      const off = (await (await page.request.get('/api/admin/emails/kinds')).json()) as Kinds
      expect(off.groups.find(({ group }) => group === 'everyone')?.enabled).toBe(false)
      const audit = await page.request.post('/api/admin/audit/search', {
        data: { action: 'email_switch.set', target: 'everyone' }
      })
      expect(((await audit.json()) as { entries: unknown[] }).entries.length).toBeGreaterThanOrEqual(2)
    })

    test('shows only the count to an admin who may view, and the API refuses them the kinds', async ({ page }) => {
      await adminOf(page, language, ['emails.view'])
      await page.goto(`/${language}/admin/emails`)

      await expect(page.getByRole('heading', { level: 2, name: words.AdminEmailCount.title })).toBeVisible()
      await expect(page.getByRole('heading', { level: 2, name: words.AdminEmailSwitches.title })).toHaveCount(0)
      expect((await page.request.get('/api/admin/emails/kinds')).status()).toBe(403)
    })

    test('is not found for an admin with neither permission, whom the API refuses too', async ({ page }) => {
      await adminOf(page, language, ['users.view'])

      await page.goto(`/${language}/admin/emails`)

      await expect(page.getByRole('heading', { level: 1 })).toHaveText(words.NotFound.title)
      expect((await page.request.get('/api/admin/emails/count')).status()).toBe(403)
      expect((await page.request.put('/api/admin/emails/switches/one', { data: { enabled: false } })).status()).toBe(
        403
      )
    })
  })
}
