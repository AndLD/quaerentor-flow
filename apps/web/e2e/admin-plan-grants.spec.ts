import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type Account, type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'

// The free subscription (task 17.6), in Ukrainian and English, on the desktop and on the phone: an admin gives a user a plan for nothing from their page,
// the user's limits follow it, an end that is not ahead is refused, and taking the plan back puts the user on Free. What is given belongs to one user of the
// spec, so the others are not touched.

const LANGUAGES = ['uk', 'en'] as const satisfies readonly Language[]

/** The admin's page of the user of an email, found by the search. */
async function openUser(page: Page, language: Language, email: string): Promise<void> {
  const words = messages[language].AdminUsers
  await page.goto(`/${language}/admin/users`)
  await page.getByLabel(words.searchLabel).fill(email)
  await page.getByRole('button', { name: words.search }).click()
  await page.getByRole('link', { name: email }).click()
  await expect(page.getByRole('heading', { level: 2, name: email })).toBeVisible()
}

const botsOf = async (page: Page): Promise<number> =>
  ((await (await page.request.get('/api/account/limits')).json()) as { limits: { bots: number } }).limits.bots

for (const language of LANGUAGES) {
  const words = messages[language]
  const grant = words.AdminUsers.givePlan

  test.describe(`the free subscription in ${language}`, () => {
    test('gives a plan with no end, which the user has at once, and takes it back', async ({ browser, page }) => {
      await adminOf(page, language, ['users.view', 'plans.manage'])
      const userPage = await (await browser.newContext()).newPage()
      const person: Account = await signedInAccount(userPage, language)
      expect(await botsOf(userPage)).toBe(1)

      await openUser(page, language, person.email)
      const card = page.getByRole('region', { name: grant.title })
      await expect(card.getByText(grant.none)).toBeVisible()
      await card.getByRole('combobox', { name: grant.plan }).selectOption({ label: 'Pro' })
      await card.getByRole('button', { name: grant.give, exact: true }).click()

      await expect(card.getByTestId('plan-in-force')).toContainText('Pro')
      expect(await botsOf(userPage)).toBe(5)
      expect(await fitsDevice(page)).toBe(true)

      await card.getByRole('button', { name: grant.takeBack, exact: true }).click()
      await expect(card.getByText(grant.none)).toBeVisible()
      expect(await botsOf(userPage)).toBe(1)
      await userPage.context().close()
    })

    test('refuses an end that is not ahead, and gives a plan with an end that is', async ({ browser, page }) => {
      await adminOf(page, language, ['users.view', 'plans.manage'])
      const userPage = await (await browser.newContext()).newPage()
      const person: Account = await signedInAccount(userPage, language)

      await openUser(page, language, person.email)
      const card = page.getByRole('region', { name: grant.title })
      await card.getByRole('radio', { name: grant.endsAt }).check()
      await card.getByLabel(grant.endsAtLabel).fill('2020-01-01T10:00')
      await card.getByRole('button', { name: grant.give, exact: true }).click()
      await expect(card.getByRole('alert')).toHaveText(words.Errors.planGrantEndPast)
      expect(await botsOf(userPage)).toBe(1)

      await card.getByLabel(grant.endsAtLabel).fill('2099-01-01T10:00')
      await card.getByRole('button', { name: grant.give, exact: true }).click()
      await expect(card.getByTestId('plan-in-force')).toBeVisible()
      // The first plan of the list is Plus, whose limit of bots is 2
      expect(await botsOf(userPage)).toBe(2)
      await userPage.context().close()
    })

    test('is not there for an admin without plans.manage, whose routes refuse', async ({ browser, page }) => {
      await adminOf(page, language, ['users.view'])
      const userPage = await (await browser.newContext()).newPage()
      const person: Account = await signedInAccount(userPage, language)

      await openUser(page, language, person.email)
      await expect(page.getByRole('region', { name: grant.title })).toHaveCount(0)
      const id = page.url().split('/').at(-1) ?? ''
      expect(
        (
          await page.request.post(`/api/admin/users/${id}/plan-grants`, { data: { plan: 'pro', endsAt: null } })
        ).status()
      ).toBe(403)
      await userPage.context().close()
    })
  })
}
