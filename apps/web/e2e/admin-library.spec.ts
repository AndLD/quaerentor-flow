import { randomUUID } from 'node:crypto'
import { expect, type Page, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { adminOf } from './support/admin'
import { makeBot } from './support/bots'
import { expectTable } from './support/table'

// The review of the library in the admin area (task 13.13): a source a user added, approved for the suggestions and rejected again (the
// library of the other specs must suggest nothing, so this spec leaves no approved entry), told to its user; edited; and the refusals.

const TEXT = {
  uk: {
    table: 'Записи бібліотеки',
    columns: ['Джерело', 'Стан', 'Теги', 'Боти', 'Дії'],
    searchLabel: 'Частина адреси або назви',
    stateLabel: 'Стан',
    search: 'Шукати',
    dead: 'Стрічки, що не відповідають',
    approvedState: 'Схвалені',
    approve: (address: string) => `Схвалити ${address}`,
    reject: (address: string) => `Відхилити ${address}`,
    edit: (address: string) => `Змінити ${address}`,
    suggested: 'Пропонується всім ботам',
    notSuggested: 'Не пропонується',
    approved: 'Схвалено',
    rejected: 'Відхилено',
    name: 'Назва',
    address: 'Адреса',
    topics: 'Теми',
    country: 'Країна',
    save: 'Зберегти',
    topicsText: 'Теми: energy, war',
    countryText: 'Країна: Ukraine',
    notFound: 'Сторінку не знайдено'
  },
  en: {
    table: 'The entries of the library',
    columns: ['Source', 'State', 'Tags', 'Bots', 'Actions'],
    searchLabel: 'Part of an address or a name',
    stateLabel: 'State',
    search: 'Search',
    dead: 'Feeds that do not answer',
    approvedState: 'Approved',
    approve: (address: string) => `Approve ${address}`,
    reject: (address: string) => `Reject ${address}`,
    edit: (address: string) => `Edit ${address}`,
    suggested: 'Suggested to every bot',
    notSuggested: 'Not suggested',
    approved: 'Approved',
    rejected: 'Rejected',
    name: 'Name',
    address: 'Address',
    topics: 'Topics',
    country: 'Country',
    save: 'Save',
    topicsText: 'Topics: energy, war',
    countryText: 'Country: Ukraine',
    notFound: 'Page not found'
  }
} as const

/** A person who adds a site of a domain of their own to the library, in a browser of their own: the entry waits for the review. */
async function personWithSource(
  browser: Parameters<Parameters<typeof test>[2]>[0]['browser'],
  language: Language,
  kind: 'feed' | 'outlet'
): Promise<{ user: Page; domain: string; address: string }> {
  const user = await (await browser.newContext()).newPage()
  await signedInAccount(user, language)
  const botId = await makeBot(user, language)
  const domain = `${randomUUID().slice(0, 8)}.example`
  // What the library keeps it as: a feed by its address, an outlet by its domain
  const address = kind === 'feed' ? `https://${domain}/rss` : domain
  const added = await user.request.post(`/api/bots/${botId}/sources`, {
    data: { kind, address, name: domain, private: false }
  })
  expect(added.ok()).toBe(true)
  return { user, domain, address }
}

/** The page of the library, searched for an address, so that the one row is the entry of the spec. */
async function findEntry(page: Page, language: Language, address: string, state?: string): Promise<void> {
  const text = TEXT[language]
  await page.goto(`/${language}/admin/library`)
  if (state !== undefined) await page.getByLabel(text.stateLabel).selectOption({ label: state })
  await page.getByLabel(text.searchLabel).fill(address)
  await page.getByRole('button', { name: text.search, exact: true }).click()
  await expect(page.getByRole('rowheader', { name: new RegExp(address) })).toHaveCount(1)
  await expectTable(page, text.table, text.columns)
}

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the review of the library in ${language}`, () => {
    test('approves a source of a user, who is told, and rejects it again so that no other spec sees it suggested', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['library.review', 'library.manage'])
      const { user, domain } = await personWithSource(browser, language, 'outlet')
      await findEntry(page, language, domain)
      // The row of the entry: the page lists the entries of the other specs too
      const row = page.getByRole('row', { name: new RegExp(domain) })
      try {
        await expect(row.getByText(text.notSuggested, { exact: true })).toBeVisible()
        await page.getByRole('button', { name: text.approve(domain) }).click()
        await expect(row.getByText(text.suggested, { exact: true })).toBeVisible()
        await expect(row.getByRole('cell', { name: new RegExp(text.approved) })).toBeVisible()
        await expect(page.getByRole('button', { name: text.approve(domain) })).toHaveCount(0)

        // Read again from the API, as another admin would: the entry is still approved
        await findEntry(page, language, domain, text.approvedState)
        await expect(row.getByText(text.suggested, { exact: true })).toBeVisible()

        const told = (await (await user.request.post('/api/notifications/search', { data: {} })).json()) as {
          items: { kind: string; params: Record<string, string> }[]
        }
        expect(told.items.some(({ kind, params }) => kind === 'source.approved' && params['source'] === domain)).toBe(
          true
        )
      } finally {
        // The library of the other specs must suggest nothing: the entry is rejected, through the page, or the API when the page failed
        const rejected = page.getByRole('button', { name: text.reject(domain) })
        if (await rejected.isVisible()) await rejected.click()
        const { entries } = (await (
          await page.request.post('/api/admin/library/search', { data: { search: domain } })
        ).json()) as { entries: { id: string; visibility: string }[] }
        for (const { id, visibility } of entries) {
          if (visibility === 'approved')
            await page.request.put(`/api/admin/library/${id}/review`, { data: { approved: false } })
        }
      }
      await expect(row.getByRole('cell', { name: new RegExp(text.rejected) })).toBeVisible()
      await expect(row.getByText(text.notSuggested, { exact: true })).toBeVisible()
      const told = (await (await user.request.post('/api/notifications/search', { data: {} })).json()) as {
        items: { kind: string }[]
      }
      expect(told.items.some(({ kind }) => kind === 'source.rejected')).toBe(true)
    })

    test('edits the name, the address and the tags of an entry, and the library keeps them', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['library.manage'])
      const { domain, address } = await personWithSource(browser, language, 'feed')
      const renamed = `${randomUUID().slice(0, 8)}.example`
      await findEntry(page, language, domain)
      await expect(page.getByRole('button', { name: text.edit(address) })).toBeVisible()
      await expect(page.getByRole('button', { name: text.approve(address) })).toHaveCount(0)

      await page.getByRole('button', { name: text.edit(address) }).click()
      await page.getByLabel(text.name, { exact: true }).fill('The edited news')
      await page.getByLabel(text.address, { exact: true }).fill(`https://www.${renamed}/news`)
      await page.getByLabel(text.topics, { exact: true }).fill('energy, war')
      await page.getByLabel(text.country, { exact: true }).fill('Ukraine')
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.getByText(text.topicsText)).toBeVisible()
      await expect(page.getByText(text.countryText)).toBeVisible()
      await expect(page.getByText('The edited news')).toBeVisible()

      // Read again from the API, by the new address: the library keeps the address as it normalizes it
      await findEntry(page, language, renamed)
      await expect(page.getByText(text.topicsText)).toBeVisible()
    })

    test('refuses an address another entry has, and keeps the form open', async ({ browser, page }) => {
      await adminOf(page, language, ['library.manage'])
      const first = await personWithSource(browser, language, 'feed')
      const second = await personWithSource(browser, language, 'feed')
      await findEntry(page, language, first.domain)
      await page.getByRole('button', { name: text.edit(first.address) }).click()
      await page.getByLabel(text.address, { exact: true }).fill(second.address)
      await page.getByRole('button', { name: text.save }).click()
      await expect(page.locator('p[role="alert"]')).toBeVisible()
      await expect(page.getByLabel(text.address, { exact: true })).toHaveValue(second.address)
    })

    test('keeps the feeds that do not answer in a filter of their own, and is closed to an admin without the permissions', async ({
      page
    }) => {
      await adminOf(page, language, ['library.review'])
      await page.goto(`/${language}/admin/library`)
      await page.getByLabel(text.stateLabel).selectOption({ label: text.dead })
      await page.getByRole('button', { name: text.search, exact: true }).click()
      await expect(page.getByRole('search')).toBeVisible()
      // An admin of the review alone may not edit: the API says so, and the page offers no edit
      await expect(page.getByRole('button', { name: /^(Edit|Змінити)/ })).toHaveCount(0)
      expect((await page.request.put(`/api/admin/library/${randomUUID()}`, { data: { name: 'x' } })).status()).toBe(403)

      await adminOf(page, language, ['bots.view'])
      await page.goto(`/${language}/admin/library`)
      await expect(page.getByText(text.notFound)).toBeVisible()
      expect((await page.request.post('/api/admin/library/search', { data: {} })).status()).toBe(403)
    })
  })
}
