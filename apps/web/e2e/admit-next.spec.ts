import { type Browser, expect, type Page, test } from '@playwright/test'
import { type Account, type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { ADMIN_URL } from './support/ports'
import { expectTable } from './support/table'

// Letting in the next people of the waiting list by a number (task 13.16). A number takes the longest-waiting, whoever they are, so this spec
// runs alone after all the others (playwright.config.ts), and first lets in everyone who waits from the specs before it.

const TEXT = {
  uk: {
    count: 'Скільки людей',
    admit: 'Впустити',
    groups: 'Групи, яких впустили',
    groupColumns: ['Впущено', 'Людей', 'Отримали перший допис', 'Перейшли до справжньої роботи'],
    questionLabel: 'Кого це впустить',
    nobodyYet: '0 із 2',
    twoQuestion: 'Впустити 2 людини, найдовше очікуючих першими?',
    twoButton: 'Впустити 2 людини',
    twoDone: 'Впущено 2 людини, їх повідомлено листом.',
    allQuestion: 'Ви вказали 50, а впустити можна лише 1 людину: це впустить усіх.',
    oneButton: 'Впустити 1 людину',
    error: 'Вкажіть ціле число від 1 до 1000000.',
    table: 'Список очікування',
    waitingTitle: 'Ви в списку очікування'
  },
  en: {
    count: 'How many people',
    admit: 'Let in',
    groups: 'The groups let in',
    groupColumns: ['Let in on', 'People', 'Got a first post', 'Went on to real work'],
    questionLabel: 'What this lets in',
    nobodyYet: '0 of 2',
    twoQuestion: 'Let in 2 people, the longest-waiting first?',
    twoButton: 'Let in 2 people',
    twoDone: '2 people were let in, and they are told by email.',
    allQuestion: 'You typed 50, and only 1 person can be let in: this lets in all of them.',
    oneButton: 'Let in 1 person',
    error: 'Use a whole number from 1 to 1000000.',
    table: 'The waiting list',
    waitingTitle: 'You are on the waiting list'
  }
} as const satisfies Record<Language, object>

/** A person on the waiting list, in a browser of their own; each is made after the one before, so the earlier waits longer. */
async function waitingPerson(browser: Browser, language: Language): Promise<{ page: Page; person: Account }> {
  const page = await (await browser.newContext()).newPage()
  const person = await signedInAccount(page, language)
  expect((await page.request.post(`${ADMIN_URL}/?waitlist=${encodeURIComponent(person.email)}`)).status()).toBe(204)
  return { page, person }
}

const fitsTheScreen = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test.describe('letting in the next people of the waiting list', () => {
  // The languages share one waiting list, so they take turns
  test.describe.configure({ mode: 'serial' })

  for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
    const text = TEXT[language]

    test(`lets in the longest-waiting by a number, tells what it does first, and shows the group, in ${language}`, async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['waitlist.approve'])
      // Whoever waits from the specs before is let in first, so that the three below are all there is
      expect(
        (await page.request.post('/api/admin/signup/waiting/admission', { data: { count: 1_000_000 } })).ok()
      ).toBe(true)
      const first = await waitingPerson(browser, language)
      const second = await waitingPerson(browser, language)
      const third = await waitingPerson(browser, language)

      await page.goto(`/${language}/admin/signup`)
      await expect(page.getByRole('table', { name: text.table }).getByText(third.person.email)).toBeVisible()
      expect(await fitsTheScreen(page)).toBe(true)

      // Not a whole number from 1: nothing is asked
      await page.getByRole('textbox', { name: text.count }).fill('0')
      await page.getByRole('button', { name: text.admit, exact: true }).click()
      await expect(page.getByText(text.error)).toBeVisible()

      // The question says who, the longest-waiting first, and changes nothing
      await page.getByRole('textbox', { name: text.count }).fill('2')
      await page.getByRole('button', { name: text.admit, exact: true }).click()
      await expect(page.getByText(text.twoQuestion)).toBeVisible()
      const question = page.getByRole('region', { name: text.questionLabel })
      await expect(question.getByText(first.person.email)).toBeVisible()
      await expect(question.getByText(second.person.email)).toBeVisible()
      await expect(question.getByText(third.person.email)).toHaveCount(0)
      expect(await fitsTheScreen(page)).toBe(true)
      await first.page.goto(`/${language}/app`)
      await expect(first.page).toHaveURL(`/${language}/waiting`)

      await page.getByRole('button', { name: text.twoButton }).click()
      await expect(page.getByText(text.twoDone)).toBeVisible()
      await expect(page.getByRole('table', { name: text.table }).getByText(third.person.email)).toBeVisible()
      await expect(page.getByRole('table', { name: text.table }).getByText(first.person.email)).toHaveCount(0)
      await expectTable(page, text.groups, text.groupColumns)
      await expect(page.getByRole('table', { name: text.groups })).toContainText(text.nobodyYet)

      await first.page.goto(`/${language}/waiting`)
      await expect(first.page).toHaveURL(`/${language}/app`)
      await second.page.goto(`/${language}/waiting`)
      await expect(second.page).toHaveURL(`/${language}/app`)
      await third.page.goto(`/${language}/app`)
      await expect(third.page).toHaveURL(`/${language}/waiting`)
      await expect(third.page.getByRole('heading', { level: 1 })).toHaveText(text.waitingTitle)

      // A number above those who wait lets in all of them, and says so; the language before left its own groups, so the rows are counted
      const rows = page.getByRole('table', { name: text.groups }).getByRole('row')
      const before = await rows.count()
      await page.getByRole('textbox', { name: text.count }).fill('50')
      await page.getByRole('button', { name: text.admit, exact: true }).click()
      await expect(page.getByText(text.allQuestion)).toBeVisible()
      await page.getByRole('button', { name: text.oneButton }).click()
      await expect(rows).toHaveCount(before + 1)
      await third.page.goto(`/${language}/waiting`)
      await expect(third.page).toHaveURL(`/${language}/app`)
    })
  }
})
