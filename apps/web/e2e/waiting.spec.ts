import { expect, test } from '@playwright/test'
import { type Language, signedInAccount } from './support/account'
import { TEXTS } from './support/texts'
import { ADMIN_URL } from './support/ports'

// The waiting page of the sign-up's gate (task 12.16). The specs share one API, so the switches stay open; the spec backend moves one
// account onto the waiting list and approves it, as the admin area (13.9) will
const WAITING = { uk: 'Ви в списку очікування', en: 'You are on the waiting list' } as const

for (const language of ['uk', 'en'] as const satisfies readonly Language[]) {
  const text = TEXTS[language]

  test(`a person of the waiting list has only the waiting page until approved, in ${language}`, async ({ page }) => {
    const { email } = await signedInAccount(page, language)
    expect((await page.request.post(`${ADMIN_URL}/?waitlist=${encodeURIComponent(email)}`)).status()).toBe(204)

    await page.goto(`/${language}/app`)
    await expect(page).toHaveURL(`/${language}/waiting`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(WAITING[language])
    expect((await page.request.get('/api/bots')).status()).toBe(403)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

    expect((await page.request.post(`${ADMIN_URL}/?approve=${encodeURIComponent(email)}`)).status()).toBe(204)
    await page.goto(`/${language}/waiting`)
    await expect(page).toHaveURL(`/${language}/app`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(text.titles.cabinet)
  })

  test(`a person of the waiting list signs out from the waiting page, in ${language}`, async ({ page }) => {
    const { email } = await signedInAccount(page, language)
    await page.request.post(`${ADMIN_URL}/?waitlist=${encodeURIComponent(email)}`)

    await page.goto(`/${language}/waiting`)
    await page.getByRole('button', { name: text.signOut }).click()
    await expect(page).toHaveURL(`/${language}/sign-in`)
    await page.goto(`/${language}/waiting`)
    await expect(page).toHaveURL(`/${language}/sign-in?next=%2Fwaiting`)
  })
}
