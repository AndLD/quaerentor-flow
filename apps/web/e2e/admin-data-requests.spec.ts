import { randomUUID } from 'node:crypto'
import { expect, type Page, test } from '@playwright/test'
import type { Language } from './support/account'
import { adminOf } from './support/admin'
import { makeBot } from './support/bots'
import { fitsDevice } from './support/device-width'
import { expectTable } from './support/table'

// The users' data requests in the admin area (task 13.10): the domains the requests called with their failures, and the global block list. A
// call is made the way a user makes one, from the editor of the requests (a test of a fixed item), to a domain of its own that never resolves, so that no
// spec needs the network and the domains of the specs never meet.

const TEXT = {
  uk: {
    hosts: 'Домени, до яких зверталися',
    hostColumns: ['Домен', 'Звернень', 'Збоїв', 'Відмов', 'Проблема', 'Дії'],
    list: 'Список блокування',
    listColumns: ['Домен', 'Заблоковано', 'Дії'],
    noAnswer: 'збій: немає придатної відповіді',
    block: 'Заблокувати',
    blockNow: 'зараз',
    cancel: 'Скасувати',
    blocked: 'Заблоковано',
    label: 'Домен для блокування',
    add: 'Заблокувати домен',
    error: 'Це не ім’я домену.',
    notFound: 'Сторінку не знайдено'
  },
  en: {
    hosts: 'Domains called',
    hostColumns: ['Domain', 'Calls', 'Failures', 'Refusals', 'Problem', 'Actions'],
    list: 'Block list',
    listColumns: ['Domain', 'Blocked on', 'Actions'],
    noAnswer: 'failed: no usable answer',
    block: 'Block',
    blockNow: 'now',
    cancel: 'Cancel',
    blocked: 'Blocked',
    label: 'Domain to block',
    add: 'Block the domain',
    error: 'This is not a domain name.',
    notFound: 'Page not found'
  }
} as const satisfies Record<Language, object>

/** A domain of this spec alone, under the top domain that never resolves (RFC 6761): a call to it fails with no answer, with no network. */
const domainOf = (): string => `e2e-${randomUUID().slice(0, 8)}.invalid`

/** What the editor of a bot's requests says of a test of one request to an address: the problem, or none. */
async function testedProblem(
  page: Page,
  botId: string,
  url: string
): Promise<{ code: string; detail?: string } | null> {
  const answer = await page.request.post(`/api/bots/${botId}/fixed-item-tests`, { data: { requests: [{ url }] } })
  expect(answer.ok()).toBe(true)
  const { answers } = (await answer.json()) as { answers: { problem?: { code: string; detail?: string } }[] }
  return answers[0]?.problem ?? null
}

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXT[language]

  test.describe(`the data requests of the admin area in ${language}`, () => {
    test('lists a domain a request called with its refusal, blocks it after a question, and the guards then refuse it by the list', async ({
      page
    }) => {
      await adminOf(page, language, ['requests.view', 'requests.block'])
      const bot = await makeBot(page, language)
      const host = domainOf()
      expect(await testedProblem(page, bot, `https://${host}/rates?key=secret`)).toMatchObject({
        code: 'failed'
      })

      await page.goto(`/${language}/admin/data-requests`)
      expect(await fitsDevice(page)).toBe(true)
      await expectTable(page, text.hosts, text.hostColumns)
      const row = page.getByRole('table', { name: text.hosts }).getByRole('row').filter({ hasText: host })
      await expect(row).toContainText(text.noAnswer)
      await expect(page.getByText('secret')).toHaveCount(0)

      await row.getByRole('button', { name: `${text.block} ${host}` }).click()
      await page.getByRole('button', { name: text.cancel }).click()
      await expect(page.getByRole('table', { name: text.list }).getByText(host)).toHaveCount(0)
      expect(await testedProblem(page, bot, `https://${host}/`)).not.toMatchObject({ detail: 'blocked-domain' })

      await row.getByRole('button', { name: `${text.block} ${host}` }).click()
      await page.getByRole('button', { name: new RegExp(`${host} ${text.blockNow}$`) }).click()
      await expect(row).toContainText(text.blocked)
      await expectTable(page, text.list, text.listColumns)
      await expect(page.getByRole('table', { name: text.list })).toContainText(host)
      expect(await testedProblem(page, bot, `https://sub.${host}/`)).toMatchObject({
        code: 'refused',
        detail: 'blocked-domain'
      })

      await page.getByRole('button', { name: new RegExp(host) }).click()
      await expect(page.getByRole('table', { name: text.list }).getByText(host)).toHaveCount(0)
      expect(await testedProblem(page, bot, `https://sub.${host}/`)).not.toMatchObject({ detail: 'blocked-domain' })
    })

    test('adds a domain typed as an address, refuses a text that is no domain, and keeps no list for an admin who only views', async ({
      browser,
      page
    }) => {
      await adminOf(page, language, ['requests.block'])
      const host = domainOf()
      await page.goto(`/${language}/admin/data-requests`)
      expect(await fitsDevice(page)).toBe(true)
      // An admin who only blocks has no domains: the list is the page
      await expect(page.getByRole('table', { name: text.hosts })).toHaveCount(0)

      await page.getByRole('textbox', { name: text.label }).fill('not a domain')
      await page.getByRole('button', { name: text.add }).click()
      await expect(page.getByText(text.error)).toBeVisible()

      await page.getByRole('textbox', { name: text.label }).fill(`https://${host.toUpperCase()}/a/path`)
      await page.getByRole('button', { name: text.add }).click()
      await expectTable(page, text.list, text.listColumns)
      await expect(page.getByRole('table', { name: text.list })).toContainText(host)
      await expect(page.getByRole('textbox', { name: text.label })).toHaveValue('')

      const viewer = await (await browser.newContext()).newPage()
      await adminOf(viewer, language, ['requests.view'])
      await viewer.goto(`/${language}/admin/data-requests`)
      await expect(viewer.getByRole('table', { name: text.list })).toContainText(host)
      await expect(viewer.getByRole('textbox', { name: text.label })).toHaveCount(0)
      await expect(viewer.getByRole('table', { name: text.list }).getByRole('button')).toHaveCount(0)
      expect(
        (await viewer.request.post('/api/admin/data-requests/blocked', { data: { domain: 'other.example' } })).status()
      ).toBe(403)

      await page.getByRole('button', { name: new RegExp(host) }).click()
      await expect(page.getByText(host)).toHaveCount(0)
    })

    test('is not found for an admin with neither permission, and the API refuses them', async ({ page }) => {
      await adminOf(page, language, ['users.view'])
      await page.goto(`/${language}/admin/data-requests`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.notFound)
      for (const path of ['/api/admin/data-requests', '/api/admin/data-requests/blocked']) {
        expect((await page.request.get(path)).status()).toBe(403)
      }
    })
  })
}
