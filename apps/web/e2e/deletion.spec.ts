import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { TEXTS } from './support/texts'

// The export of a user's data and the deletion of an account (task 12.18): the file is downloaded, the deletion is asked for with the
// password, the person signs in during the 30 days to the page of the deletion, keeps the account, and the cabinet opens.

const FILE_NAME = /^quaerentor-data-\d{4}-\d{2}-\d{2}\.json$/

async function downloaded(page: Page, link: string): Promise<{ name: string; data: { profile: { email: string } } }> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: link }).first().click()
  ])
  const path = await download.path()
  return {
    name: download.suggestedFilename(),
    data: JSON.parse(readFileSync(path, 'utf8')) as { profile: { email: string } }
  }
}

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXTS[language]
  const { deletion } = text

  test(`a person exports their data, deletes the account, signs in during the window and keeps it, in ${language}`, async ({
    page
  }) => {
    const account = await signedInAccount(page, language)
    await page.goto(`/${language}/app/settings`)
    const card = page.getByRole('region', { name: deletion.card })
    await expect(card).toBeVisible()

    // The export is a plain link: the file is the API's answer
    const exported = await downloaded(page, deletion.export)
    expect(exported.name).toMatch(FILE_NAME)
    expect(exported.data.profile.email).toBe(account.email)

    // A first button only opens the confirmation, which offers the export again
    await expect(page.getByRole('heading', { name: deletion.confirmTitle })).toHaveCount(0)
    await card.getByRole('button', { name: deletion.open }).click()
    await expect(card.getByRole('heading', { name: deletion.confirmTitle })).toBeVisible()
    await expect(card.getByRole('link', { name: deletion.export })).toHaveCount(2)

    await card.getByLabel(deletion.yourPassword).fill('not the password at all')
    await card.getByRole('button', { name: deletion.submit }).click()
    await expect(card.getByRole('alert')).toContainText(deletion.currentPasswordRefused)
    await expect(page).toHaveURL(`/${language}/app/settings`)

    await card.getByLabel(deletion.yourPassword).fill(account.password)
    await card.getByRole('button', { name: deletion.submit }).click()
    await expect(page).toHaveURL(`/${language}/sign-in?notice=deletion-scheduled`)
    await expect(page.getByRole('status')).toContainText(deletion.scheduledNotice)
    // The session is over: the cabinet asks for a sign-in
    await page.goto(`/${language}/app`)
    await expect(page).toHaveURL(`/${language}/sign-in?next=%2Fapp`)

    // A person may sign in during the 30 days, and has the page of the deletion only
    await page.getByLabel(text.email, { exact: true }).fill(account.email)
    await page.getByLabel(text.password, { exact: true }).fill(account.password)
    await page.getByRole('button', { name: text.signIn }).click()
    await expect(page).toHaveURL(`/${language}/deletion`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(deletion.pageTitle)
    expect((await page.request.get('/api/bots')).status()).toBe(403)
    await page.goto(`/${language}/app/settings`)
    await expect(page).toHaveURL(`/${language}/deletion`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    expect((await downloaded(page, deletion.export)).data.profile.email).toBe(account.email)

    await page.getByRole('button', { name: deletion.keep }).click()
    await expect(page).toHaveURL(`/${language}/app`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.titles.cabinet)
    expect((await page.request.get('/api/bots')).status()).toBe(200)
    await page.goto(`/${language}/deletion`)
    await expect(page).toHaveURL(`/${language}/app`)
  })
}
