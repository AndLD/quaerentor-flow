import { type Browser, expect, type Page, test } from '@playwright/test'
import { type Account, type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { expectTable } from './support/table'
import { ADMIN_URL } from './support/ports'

// The sign-up in the admin area (task 13.9): the waiting list with an approval and a removal, and the switches. The specs share one API, so a
// spec leaves the switches as it found them: it only turns the cap on at a number no spec reaches, and off again. Opening or closing the
// sign-up and the waiting list are checked by the API's integration test, since they would stop every spec that signs up.

const TEXT = {
  uk: {
    table: 'Список очікування',
    columns: ['Пошта', 'Ім’я', 'Чекає з', 'Дії'],
    approve: 'Схвалити',
    remove: 'Видалити',
    cancel: 'Скасувати',
    capOn: 'Обмежити активні акаунти (ліміт)',
    cap: 'Ліміт',
    save: 'Зберегти перемикачі',
    saved: 'Перемикачі збережено.',
    capError: 'Вкажіть ціле число від 0 до 1000000.',
    waiting: 'Список очікування',
    notFound: 'Сторінку не знайдено'
  },
  en: {
    table: 'The waiting list',
    columns: ['Email', 'Name', 'Waiting since', 'Actions'],
    approve: 'Approve',
    remove: 'Remove',
    cancel: 'Cancel',
    capOn: 'Limit the active accounts (the cap)',
    cap: 'The cap',
    save: 'Save the switches',
    saved: 'The switches are saved.',
    capError: 'Use a whole number from 0 to 1000000.',
    waiting: 'The waiting list',
    notFound: 'Page not found'
  }
} as const satisfies Record<Language, object>

/** A person on the waiting list, in a browser of their own. */
async function waitingPerson(browser: Browser, language: Language): Promise<{ page: Page; person: Account }> {
  const page = await (await browser.newContext()).newPage()
  const person = await signedInAccount(page, language)
  expect((await page.request.post(`${ADMIN_URL}/?waitlist=${encodeURIComponent(person.email)}`)).status()).toBe(204)
  return { page, person }
}

const fitsTheScreen = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the sign-up of the admin area in ${language}`, () => {
    test('approves a person of the waiting list, who then has the cabinet', async ({ browser, page }) => {
      await adminOf(page, language, ['waitlist.approve'])
      const { page: person, person: account } = await waitingPerson(browser, language)
      await person.goto(`/${language}/app`)
      await expect(person).toHaveURL(`/${language}/waiting`)

      await page.goto(`/${language}/admin/signup`)
      await expect(page.getByText(account.email)).toBeVisible()
      // An approver has neither the switches nor the removal
      await expect(page.getByRole('button', { name: text.save })).toHaveCount(0)
      await expect(page.getByRole('button', { name: new RegExp(`^${text.remove}`) })).toHaveCount(0)
      await expectTable(page, text.table, text.columns)

      await page.getByRole('button', { name: `${text.approve} ${account.email}` }).click()
      await expect(page.getByText(account.email)).toHaveCount(0)

      await person.goto(`/${language}/waiting`)
      await expect(person).toHaveURL(`/${language}/app`)
    })

    test('removes a person of the waiting list at their request, after a confirmation: their record and session are gone', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['signup.manage'])
      const { page: person, person: account } = await waitingPerson(browser, language)

      await page.goto(`/${language}/admin/signup`)
      await expect(page.getByText(account.email)).toBeVisible()
      await page.getByRole('button', { name: `${text.remove} ${account.email}` }).click()
      await page.getByRole('button', { name: text.cancel }).click()
      await expect(page.getByText(account.email)).toBeVisible()
      expect((await person.request.get('/api/account')).status()).not.toBe(401)

      await page.getByRole('button', { name: `${text.remove} ${account.email}` }).click()
      await page.getByRole('button', { name: `${text.remove} ${account.email}` }).click()
      await expect(page.getByText(account.email)).toHaveCount(0)
      expect((await person.request.get('/api/account')).status()).toBe(401)
    })

    test('saves the cap and turns it off again, refuses what is not a number, and is not found for an admin with neither permission', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['signup.manage'])
      await page.goto(`/${language}/admin/signup`)
      expect(await fitsTheScreen(page)).toBe(true)

      await page.getByRole('checkbox', { name: text.capOn }).click()
      await page.getByRole('textbox', { name: text.cap }).fill('many')
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.getByText(text.capError)).toBeVisible()

      await page.getByRole('textbox', { name: text.cap }).fill('1000000')
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.getByText(text.saved)).toBeVisible()
      expect(((await (await page.request.get('/api/admin/signup')).json()) as { switches: object }).switches).toEqual({
        open: true,
        waitingList: false,
        cap: 1_000_000
      })

      await page.getByRole('checkbox', { name: text.capOn }).click()
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.getByText(text.saved)).toBeVisible()
      expect(
        ((await (await page.request.get('/api/admin/signup')).json()) as { switches: { cap: unknown } }).switches.cap
      ).toBeNull()

      const other = await (await browser.newContext()).newPage()
      await adminOf(other, language, ['users.view'])
      await other.goto(`/${language}/admin/signup`)
      await expect(other.getByRole('heading', { level: 1 })).toHaveText(text.notFound)
      expect((await other.request.get('/api/admin/signup')).status()).toBe(403)
      expect(
        (await other.request.put('/api/admin/signup', { data: { open: true, waitingList: false, cap: 1 } })).status()
      ).toBe(403)
    })
  })
}
