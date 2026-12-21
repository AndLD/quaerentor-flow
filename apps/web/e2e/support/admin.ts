import { expect, type Page } from '@playwright/test'
import { type Account, createAccount, type Language, signInThroughApi, STUB_AUTHENTICATOR_CODE } from './account'

const DISMISS: Readonly<Record<Language, string>> = { uk: 'Прибрати сповіщення', en: 'Dismiss the notification' }

/** Where the backend of the specs does what an admin of the admin area does (apps/api/test/e2e/support/backend.mjs). */
const ADMIN_URL = 'http://127.0.0.1:3105'

export const grant = async (page: Page, { email }: Account, permissions: readonly string[]): Promise<void> => {
  const answer = await page.request.post(
    `${ADMIN_URL}/?grantRole=${encodeURIComponent(email)}&permissions=${permissions.join(',')}`
  )
  expect(answer.status()).toBe(204)
}

/** An account with a role of these permissions, signed in with the code of its authenticator app, as the admin area accepts it. */
export async function adminOf(page: Page, language: Language, permissions: readonly string[]): Promise<Account> {
  const account = await createAccount(page.request, language, { label: 'admin' })
  await signInThroughApi(page, account)
  // The specs run side by side against one service, so an admin of one hears of every account that the others make: a toast that lies over
  // what a spec is about to click is closed, as a person would close it
  await page.addLocatorHandler(
    page.getByRole('button', { name: DISMISS[language] }).last(),
    async (dismiss) => {
      await dismiss.click()
    },
    { noWaitAfter: true }
  )
  expect((await page.request.post('/api/account/authenticator', { data: { password: account.password } })).ok()).toBe(
    true
  )
  const code = { code: STUB_AUTHENTICATOR_CODE }
  expect((await page.request.post('/api/account/authenticator/confirm', { data: code })).ok()).toBe(true)
  await grant(page, account, permissions)
  await page.request.delete('/api/session')
  const waiting = await page.request.post('/api/session', {
    data: { email: account.email, password: account.password }
  })
  expect(waiting.status()).toBe(403)
  expect((await page.request.post('/api/session/second-factor', { data: code })).ok()).toBe(true)
  return account
}
