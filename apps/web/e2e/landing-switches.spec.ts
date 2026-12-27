import { expect, test } from '@playwright/test'
import type { Language } from './support/account'
import { adminOf } from './support/admin'
import { noOverflow } from './support/bots'

// The landing page's main button at each state of the sign-up's switches (task 14.1). The switches reach every spec that signs up, so this spec
// runs by itself, after the others (the projects `switches-*` of the Playwright config), one test at a time, and puts them back at the end.
test.describe.configure({ mode: 'default' })

const OPEN = { open: true, waitingList: false, cap: null }

const TEXT = {
  uk: {
    signUp: 'Зареєструватися',
    waiting: 'Долучитися до списку очікування',
    note: 'Людей впускають по черзі',
    promise: 'Те, за чим ви стежите, знайде вас'
  },
  en: {
    signUp: 'Sign up',
    waiting: 'Join the waiting list',
    note: 'People are let in in turn',
    promise: 'What you follow finds you'
  }
} as const satisfies Record<Language, object>

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test(`the main button follows the switches of the sign-up with no deployment, in ${language}`, async ({ page }) => {
    await adminOf(page, language, ['signup.manage'])
    const set = async (switches: object): Promise<void> => {
      expect((await page.request.put('/api/admin/signup', { data: switches })).ok()).toBe(true)
    }
    // The main button of the page, not the header's "Sign up" (I-226)
    const signUp = page.getByRole('main').getByRole('link', { name: text.signUp })
    const waiting = page.getByRole('main').getByRole('link', { name: text.waiting })
    try {
      await set(OPEN)
      await page.goto(`/${language}`)
      await expect(signUp).toBeVisible()
      await expect(waiting).toHaveCount(0)

      // The waiting list is on: the button says so, with what happens then
      await set({ ...OPEN, waitingList: true })
      await page.goto(`/${language}`)
      await expect(waiting).toBeVisible()
      await expect(page.getByText(new RegExp(text.note))).toBeVisible()
      await expect(signUp).toHaveCount(0)
      await noOverflow(page)
      await waiting.click()
      await expect(page).toHaveURL(`/${language}/sign-up`)

      // The cap is reached: the new people wait too, though the list is off
      await set({ ...OPEN, cap: 0 })
      await page.goto(`/${language}`)
      await expect(waiting).toBeVisible()

      // The sign-up is off: no button, and the rest of the page stays
      await set({ ...OPEN, open: false })
      await page.goto(`/${language}`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.promise)
      await expect(signUp).toHaveCount(0)
      await expect(waiting).toHaveCount(0)
      await noOverflow(page)
    } finally {
      await set(OPEN)
    }
  })
}
