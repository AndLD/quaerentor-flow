import { expect, test } from '@playwright/test'
import { signedInAccount } from './support/account'
import { logLinesSince, logMark } from './support/server-log'

// The cabinet's layout sends a visitor with no session to the sign-in, and one of the waiting list to the waiting page, while the page under
// it reads the API at the same time (I-44). The API says 401 or 403 to those reads; they send the visitor away as the layout does, so the
// server logs no error for them. The specs share one server, so only these two answers are looked for: no read of the cabinet causes them
const ADMIN_URL = 'http://127.0.0.1:3105'
// The edge sends a visitor with no cookie to the sign-in at once, asking to come back to the page; the layout, which a visitor with a cookie
// of an over session reaches, asks to come back to the cabinet
const PAGES = [
  { path: 'app', next: '%2Fapp' },
  { path: 'app/bots', next: '%2Fapp%2Fbots' }
] as const

for (const language of ['uk', 'en'] as const) {
  test(`a visitor whose session is over is sent to the sign-in from the pages of the cabinet without an error in the log, in ${language}`, async ({
    page
  }) => {
    await page.context().addCookies([{ name: 'session', value: 'over', url: 'http://localhost:3100' }])
    const mark = logMark()

    for (const { path } of PAGES) {
      await page.goto(`/${language}/${path}`)
      await expect(page).toHaveURL(`/${language}/sign-in?next=%2Fapp`)
    }
    await page.waitForLoadState('networkidle')

    expect(logLinesSince(mark, 'The API answered 401')).toEqual([])
  })

  test(`a visitor with no session is sent to the sign-in from the pages of the cabinet without an error in the log, in ${language}`, async ({
    page
  }) => {
    const mark = logMark()

    for (const { path, next } of PAGES) {
      await page.goto(`/${language}/${path}`)
      await expect(page).toHaveURL(`/${language}/sign-in?next=${next}`)
    }
    await page.waitForLoadState('networkidle')

    expect(logLinesSince(mark, 'The API answered 401')).toEqual([])
  })

  test(`a person of the waiting list is sent to the waiting page from the pages of the cabinet without an error in the log, in ${language}`, async ({
    page
  }) => {
    const { email } = await signedInAccount(page, language)
    await page.request.post(`${ADMIN_URL}/?waitlist=${encodeURIComponent(email)}`)
    const mark = logMark()

    for (const { path } of PAGES) {
      await page.goto(`/${language}/${path}`)
      await expect(page).toHaveURL(`/${language}/waiting`)
    }
    await page.waitForLoadState('networkidle')

    expect(logLinesSince(mark, 'The API answered 403')).toEqual([])
  })
}
