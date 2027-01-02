import { expect, type Page, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type Account, type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { makeBot } from './support/bots'
import { fitsDevice } from './support/device-width'

// What stays active when a plan shrinks (task 17.9), in Ukrainian and English, on the desktop and on the phone. A trial's end is a shrink like any other
// (the one rule of the plan lowers it), and a spec cannot move the clock of the service; so the plan of the person is given by an admin and taken back, which
// leads to the same place. Three bots made while the plan allowed them: after the shrink the oldest stays active and the others are paused by the plan, the
// person sees it, chooses another bot, and a bot the plan paused has no "resume" that would pass the limit.

const LANGUAGES = ['uk', 'en'] as const satisfies readonly Language[]

const statesOf = async (page: Page): Promise<string[]> =>
  (
    (await (await page.request.get('/api/bots')).json()) as {
      bots: { name: string; state: string; pauseReason?: string }[]
    }
  ).bots
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .map(({ state, pauseReason }) => `${state}${pauseReason === undefined ? '' : `:${pauseReason}`}`)

for (const language of LANGUAGES) {
  const words = messages[language]
  const choice = words.PlanChoice

  test.describe(`what stays active when the plan shrinks in ${language}`, () => {
    test('keeps the oldest bot, pauses the rest by the plan, and lets the person choose another', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['users.view', 'plans.manage'])
      const userPage = await (await browser.newContext()).newPage()
      const person: Account = await signedInAccount(userPage, language)
      const userId = ((await (await userPage.request.get('/api/account')).json()) as { id: string }).id

      // Pro holds the three bots; its end, by the admin, is the shrink
      const given = await page.request.post(`/api/admin/users/${userId}/plan-grants`, {
        data: { plan: 'pro', endsAt: null }
      })
      expect(given.status()).toBe(201)
      const grantId = ((await given.json()) as { inForce: { id: string } }).inForce.id
      for (const name of ['A news', 'B weather', 'C sport']) await makeBot(userPage, language, name)
      await userPage.goto(`/${language}/app/settings/plan-choice`)
      await expect(userPage.getByTestId('plan-choice-none')).toHaveText(choice.none)

      expect((await page.request.delete(`/api/admin/users/${userId}/plan-grants/${grantId}`)).ok()).toBe(true)

      // The oldest stays, and the other two rest: nothing is deleted
      await userPage.goto(`/${language}/app/settings/plan-choice`)
      await expect(userPage.getByTestId('plan-choice')).toBeVisible()
      expect(await statesOf(userPage)).toEqual(['active', 'paused:plan', 'paused:plan'])
      await expect(userPage.getByText(choice.state.resting).first()).toBeVisible()
      expect(await fitsDevice(userPage)).toBe(true)

      // A paused bot has no press that would pass the limit: its page leads to the choice instead
      const bots = (
        (await (await userPage.request.get('/api/bots')).json()) as {
          bots: { id: string; name: string; state: string }[]
        }
      ).bots
      const resting = bots.find(({ name, state }) => name === 'C sport' && state === 'paused')
      expect(resting).toBeDefined()
      expect((await userPage.request.post(`/api/bots/${resting?.id ?? ''}/resume`)).status()).toBe(409)
      await userPage.goto(`/${language}/app/bots/${resting?.id ?? ''}`)
      await expect(userPage.getByRole('link', { name: words.Bots.control.chooseWhatStays })).toBeVisible()

      // The person moves the one place to another bot
      await userPage.goto(`/${language}/app/settings/plan-choice`)
      const keeps = userPage.getByRole('checkbox', { name: choice.keepBot })
      await keeps.nth(0).click()
      await keeps.nth(2).click()
      await userPage.getByRole('button', { name: choice.save }).click()
      await expect(userPage.getByTestId('plan-choice-saved')).toBeVisible()
      expect(await statesOf(userPage)).toEqual(['paused:plan', 'paused:plan', 'active'])
      expect(await fitsDevice(userPage)).toBe(true)

      // The plan comes back, and so do the bots
      const back = await page.request.post(`/api/admin/users/${userId}/plan-grants`, {
        data: { plan: 'pro', endsAt: null }
      })
      expect(back.status()).toBe(201)
      await userPage.goto(`/${language}/app/settings/plan-choice`)
      await expect(userPage.getByTestId('plan-choice-none')).toBeVisible()
      expect(await statesOf(userPage)).toEqual(['active', 'active', 'active'])
      expect(person.email).toContain('@')
      await userPage.context().close()
    })
  })
}
