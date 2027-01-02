import { expect, test } from '@playwright/test'
import { messages } from '../src/i18n/messages'
import { type AccountLanguage, createAccount, signInThroughApi } from './support/account'
import { adminOf } from './support/admin'
import { fitsDevice } from './support/device-width'
import { ADMIN_URL } from './support/ports'

// The board of support in the admin area (task 18.4): a triage, an answer and a status change, which the user reads on their side; the severity of an incident
// by hand, with the link to its event; the clean-up switched off and on; the board in the six languages at the width of the device; and who may open it.

const LANGUAGES = ['uk', 'en', 'ru', 'fr', 'de', 'pl'] as const satisfies readonly AccountLanguage[]
const words = messages.en.AdminSupport

test('an admin reads a report with its account, answers it and sets its status, and the user reads both', async ({
  page,
  browser
}) => {
  const title = `The bot of the morning posts nothing ${String(Date.now())}`
  const asker = await browser.newPage()
  const account = await createAccount(asker.request, 'en', { label: 'asker' })
  await signInThroughApi(asker, account)
  const made = await asker.request.post('/api/support/reports', {
    data: {
      kind: 'problem',
      text: title,
      pictures: [],
      context: { page: '/app/bots', browser: 'Firefox on Linux', botId: null, runId: null }
    }
  })
  expect(made.status()).toBe(201)
  const { id } = (await made.json()) as { id: string }

  await adminOf(page, 'en', ['support.view', 'support.manage', 'audit.view'])
  await page.goto('/en/admin/support')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(messages.en.Admin.supportPage.title)
  await page
    .getByTestId('reports-list')
    .getByRole('link', { name: new RegExp(title) })
    .click()

  await expect(page).toHaveURL(new RegExp(`/admin/support/reports/${id}$`))
  await expect(page.getByTestId('report-account')).toHaveText(account.email)
  await expect(page.getByText('Firefox on Linux')).toBeVisible()
  expect(await fitsDevice(page)).toBe(true)

  await page.getByLabel(words.report.answerLabel).fill('We are looking at it, and write when it is fixed')
  await page.getByRole('button', { name: words.report.answerSend }).click()
  await expect(page.getByText('We are looking at it, and write when it is fixed')).toBeVisible()
  await expect(page.getByText(words.report.author.admin, { exact: true })).toBeVisible()

  await page.getByLabel(words.statusLabel, { exact: true }).selectOption('resolved')
  await page.getByRole('button', { name: words.report.statusSave }).click()
  await expect(page.getByText(/^Closed /)).toBeVisible()

  // The user reads it as the support's, with no admin named
  await asker.goto(`/en/app/reports/${id}`)
  await expect(asker.getByText('We are looking at it, and write when it is fixed')).toBeVisible()
  await expect(asker.getByText(messages.en.Reports.author.admin, { exact: true })).toBeVisible()
  await expect(asker.getByText(messages.en.Reports.status.resolved, { exact: true })).toBeVisible()
  await expect(asker.getByText('support.manage')).toHaveCount(0)

  const log = await page.request.post('/api/admin/audit/search', { data: { target: id } })
  const entries = ((await log.json()) as { entries: { action: string }[] }).entries.map(({ action }) => action)
  expect(entries).toEqual(expect.arrayContaining(['support.answer', 'support.report_status']))
  await asker.close()
})

test('an admin sets the severity of an incident by hand and finds its event at Sentry', async ({ page }) => {
  const kind = `BoardError${String(Date.now())}`
  await adminOf(page, 'en', ['support.view', 'support.manage', 'audit.view'])
  const made = await page.request.post(`${ADMIN_URL}/?makeIncident=${kind}&sentry=0123456789abcdef`)
  expect(made.ok()).toBe(true)
  const { id } = (await made.json()) as { id: string }

  await page.goto('/en/admin/support')
  await page
    .getByTestId('incidents-list')
    .getByRole('link', { name: new RegExp(kind) })
    .click()
  await expect(page).toHaveURL(new RegExp(`/admin/support/incidents/${id}$`))
  await expect(page.getByTestId('incident-severity-origin')).toHaveText(words.incident.byRules)
  expect(await fitsDevice(page)).toBe(true)

  await page.getByLabel(words.severityLabel, { exact: true }).selectOption('critical')
  await page.getByRole('button', { name: words.incident.severitySave }).click()
  await expect(page.getByTestId('incident-severity-origin')).toHaveText(words.incident.byHand)
  await expect(page.getByText(words.severity.critical, { exact: true }).first()).toBeVisible()

  // Sentry is off in the specs' service, so the page says there is no address to lead to
  await expect(page.getByText(words.incident.sentryNone)).toBeVisible()
  const detail = (await (await page.request.get(`/api/admin/support/incidents/${id}`)).json()) as {
    severity: string
    severityByHand: boolean
  }
  expect(detail).toMatchObject({ severity: 'critical', severityByHand: true })
  const log = await page.request.post('/api/admin/audit/search', {
    data: { action: 'support.incident_severity', target: id }
  })
  expect(((await log.json()) as { entries: unknown[] }).entries).toHaveLength(1)
})

test('an admin switches the clean-up of the closed incidents off and on again, and each change is in the audit log', async ({
  page
}) => {
  await adminOf(page, 'en', ['support.view', 'support.manage', 'audit.view'])
  await page.goto('/en/admin/support')
  const state = page.getByTestId('cleanup-state')

  await page.getByRole('switch').click()
  await page.getByLabel(words.cleanup.days).fill('30')
  await page.getByRole('button', { name: words.cleanup.save, exact: true }).click()
  await expect(state).toHaveText(words.cleanup.stateOff)

  await page.getByRole('switch').click()
  await page.getByLabel(words.cleanup.days).fill('90')
  await page.getByRole('button', { name: words.cleanup.save, exact: true }).click()
  await expect(state).toHaveText(words.cleanup.stateOn.replace('{days}', '90'))

  const log = await page.request.post('/api/admin/audit/search', { data: { action: 'support.cleanup' } })
  expect(((await log.json()) as { entries: unknown[] }).entries.length).toBeGreaterThanOrEqual(2)
})

test('is not found for an admin without support.view or support.manage, whom the API refuses too', async ({ page }) => {
  await adminOf(page, 'en', ['users.view'])

  await page.goto('/en/admin/support')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(messages.en.NotFound.title)
  expect((await page.request.post('/api/admin/support/reports/search', { data: {} })).status()).toBe(403)
  expect((await page.request.put('/api/admin/support/cleanup', { data: { enabled: false, days: 7 } })).status()).toBe(
    403
  )
})

for (const language of LANGUAGES) {
  test(`the board is in ${language}, with nothing cut at the width of the device`, async ({ page }) => {
    await adminOf(page, language, ['support.view'])

    await page.goto(`/${language}/admin/support`)

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(messages[language].Admin.supportPage.title)
    await expect(page.getByText(messages[language].AdminSupport.cleanup.title)).toBeVisible()
    // Read only: the clean-up has no form for an admin who may only read
    await expect(page.getByRole('switch')).toHaveCount(0)
    expect(await fitsDevice(page)).toBe(true)
  })
}
