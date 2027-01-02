import { expect, test } from '@playwright/test'
import { type AccountLanguage, createAccount, signInThroughApi } from './support/account'
import { noOverflow } from './support/bots'
import { ADMIN_URL } from './support/ports'
import { pngOf } from './support/png'

// The reports of a user to the support (task 18.2): a report with a picture, its answer and status as the admins' board will set them (the spec writes them
// as it will), the opening of a closed report again, and the form in every language. The specs run at the desktop's width and at the phone's.

const WORDS = {
  en: {
    report: 'Report a problem',
    text: 'Your message',
    send: 'Send',
    pictures: 'Add pictures (up to 3)',
    myReports: 'My reports',
    answer: 'There is an answer',
    open: 'Open again',
    reopenLabel: 'Open this report again',
    resolved: 'Resolved',
    newStatus: 'New',
    support: 'Support',
    secretRefused: 'The message was not sent'
  }
} as const

const TITLES: Record<AccountLanguage, string> = {
  uk: 'Повідомити про проблему',
  en: 'Report a problem',
  ru: 'Сообщить о проблеме',
  de: 'Ein Problem melden',
  fr: 'Signaler un problème',
  pl: 'Zgłoś problem'
}

const reportIdOf = (url: string): string => url.split('/').at(-1) ?? ''

test('a user sends a report with a picture, reads the answer and opens the closed report again', async ({ page }) => {
  const words = WORDS.en
  const account = await createAccount(page.request, 'en', { label: 'reporter' })
  await signInThroughApi(page, account)

  await page.goto('/en/app/reports')
  await expect(page.getByRole('heading', { name: words.myReports })).toBeVisible()
  await page.getByRole('link', { name: words.report }).click()
  await expect(page).toHaveURL(/\/app\/reports\/new$/)
  await noOverflow(page)

  // What goes with the report is listed before it is sent
  await expect(page.getByRole('heading', { name: 'What goes with your message' })).toBeVisible()
  await page.getByLabel(words.text, { exact: true }).fill('The run of my bot fails every morning')
  await page.locator('input[type="file"]').setInputFiles({
    name: 'screen.png',
    mimeType: 'image/png',
    buffer: pngOf(120, 80, [30, 120, 200])
  })
  await expect(page.getByAltText('Picture 1')).toBeVisible()
  await page.getByRole('button', { name: words.send }).click()

  // The conversation: the message with its picture, the status, and the form to write on
  await expect(page).toHaveURL(/\/app\/reports\/[0-9a-f-]{36}$/)
  const id = reportIdOf(page.url())
  await expect(page.getByRole('heading', { name: 'The run of my bot fails every morning' })).toBeVisible()
  await expect(page.getByText(words.newStatus, { exact: true })).toBeVisible()
  const shot = page.getByAltText('Picture 1')
  await expect(shot).toBeVisible()
  await expect
    .poll(() => shot.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0))
    .toBe(true)
  await noOverflow(page)

  // An admin answers and resolves it, as the board will (18.4)
  const answered = await page.request.post(
    `${ADMIN_URL}/?answerReport=${id}&status=resolved&text=${encodeURIComponent('Fixed in the last update')}`
  )
  expect(answered.status()).toBe(204)
  await page.reload()
  await expect(page.getByText('Fixed in the last update')).toBeVisible()
  await expect(page.getByText(words.support, { exact: true })).toBeVisible()
  await expect(page.getByText(words.resolved, { exact: true })).toBeVisible()
  await page.goto('/en/app/reports')
  await expect(page.getByText(words.answer)).toBeVisible()
  await noOverflow(page)

  // One more message opens the closed report again
  await page.getByRole('link', { name: 'The run of my bot fails every morning' }).click()
  await page.getByLabel(words.reopenLabel).fill('It failed again this morning')
  await page.getByRole('button', { name: words.open }).click()
  await expect(page.getByText('It failed again this morning')).toBeVisible()
  await expect(page.getByText(words.newStatus, { exact: true })).toBeVisible()
  await expect(page.getByText(words.resolved, { exact: true })).toHaveCount(0)
})

test('opens the form from a run with the page, the bot and the run filled in, and refuses a text that holds a key', async ({
  page
}) => {
  const account = await createAccount(page.request, 'en', { label: 'reporter' })
  await signInThroughApi(page, account)
  await page.goto('/en/app/reports/new?from=%2Fapp%2Fbots%2Fnothing%3Ftoken%3Dabc')

  // A query of the address never goes with a report, and no bot that is not the person's is named
  await expect(page.getByText('/app/bots/nothing', { exact: true })).toBeVisible()
  await expect(page.getByText('token=abc')).toHaveCount(0)
  await page.getByLabel(WORDS.en.text, { exact: true }).fill('my key is AIzaSyA1234567890abcdefghijklmnopqrstuv')
  await expect(page.getByText('This looks like a key or a token')).toBeVisible()
  await page.getByRole('button', { name: WORDS.en.send }).click()
  await expect(page.getByRole('alert').filter({ hasText: WORDS.en.secretRefused })).toBeVisible()
  await expect(page).toHaveURL(/\/app\/reports\/new/)
})

test('a user reads only their own report: another account is told there is none', async ({ page, browser }) => {
  const owner = await createAccount(page.request, 'en', { label: 'owner' })
  await signInThroughApi(page, owner)
  const made = await page.request.post('/api/support/reports', {
    data: {
      kind: 'idea',
      text: 'A private wish',
      pictures: [],
      context: { page: '/app', browser: '', botId: null, runId: null }
    }
  })
  expect(made.status()).toBe(201)
  const { id } = (await made.json()) as { id: string }

  const other = await browser.newContext()
  const stranger = await other.newPage()
  await signInThroughApi(stranger, await createAccount(stranger.request, 'en', { label: 'stranger' }))
  expect((await stranger.request.get(`/api/support/reports/${id}`)).status()).toBe(404)
  await stranger.goto(`/en/app/reports/${id}`)
  await expect(stranger.getByText('A private wish')).toHaveCount(0)
  await stranger.goto('/en/app/reports')
  await expect(stranger.getByText('A private wish')).toHaveCount(0)
  await other.close()
})

for (const language of Object.keys(TITLES) as AccountLanguage[]) {
  test(`shows the form of a report in ${language}, and fits the width of the device`, async ({ page }) => {
    const account = await createAccount(page.request, language, { label: 'words' })
    await signInThroughApi(page, account)
    await page.goto(`/${language}/app/reports`)
    await expect(page.getByRole('link', { name: TITLES[language] })).toBeVisible()
    await noOverflow(page)
    await page.goto(`/${language}/app/reports/new`)
    await expect(page.getByRole('heading', { level: 1, name: TITLES[language] })).toBeVisible()
    await noOverflow(page)
  })
}
