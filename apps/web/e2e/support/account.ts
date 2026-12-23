import { randomUUID } from 'node:crypto'
import { type APIRequestContext, expect, type Page } from '@playwright/test'

/** The code the stub of Cognito sends to everyone (packages/modules/test/support/accounts/cognito-stub.ts). */
export const STUB_CODE = '123456'

/** The code every authenticator app of the stub shows. */
export const STUB_AUTHENTICATOR_CODE = '246810'

export const PASSWORD = 'a long enough password'

export type Language = 'uk' | 'en'

export interface Account {
  readonly email: string
  readonly password: string
  readonly language: Language
}

/** An email no other test uses: the specs run in parallel against one user pool. */
export const uniqueEmail = (label: string): string => `${label}-${randomUUID().slice(0, 8)}@example.com`

/** Makes an account through the API, with its email confirmed unless the spec says it waits for the code. */
export async function createAccount(
  request: APIRequestContext,
  language: Language,
  { confirmed = true, label = 'person' }: { confirmed?: boolean; label?: string } = {}
): Promise<Account> {
  const account = { email: uniqueEmail(label), password: PASSWORD, language }
  const signUp = await request.post('/api/sign-up', { data: { ...account, acceptsTerms: true } })
  if (!signUp.ok()) throw new Error(`The sign-up of a test account failed: ${String(signUp.status())}`)
  if (confirmed) {
    const confirm = await request.post('/api/sign-up/confirm', { data: { email: account.email, code: STUB_CODE } })
    if (!confirm.ok()) throw new Error(`The confirmation of a test account failed: ${String(confirm.status())}`)
  }
  return account
}

/**
 * Signs a page in through the API, as the sign-in page does, without the page: the fast way to a signed-in browser. The onboarding and the
 * tour are behind the account that results (task 12.10), so that the specs of the cabinet's pages open them as their users find them.
 */
export async function signInThroughApi(page: Page, { email, password }: Account): Promise<void> {
  const response = await page.request.post('/api/session', { data: { email, password } })
  if (!response.ok()) throw new Error(`The sign-in of a test account failed: ${String(response.status())}`)
  // A waiting account may change nothing, and needs neither: it has only its waiting page
  await page.request.patch('/api/account', { data: { onboardingDone: true, tourDone: true } })
}

/** A made account, signed in. */
export async function signedInAccount(page: Page, language: Language): Promise<Account> {
  const account = await createAccount(page.request, language)
  await signInThroughApi(page, account)
  return account
}

/** At the stub of Google: the person picks the account of this email. */
export async function chooseAtGoogle(page: Page, email: string): Promise<void> {
  await expect(page).toHaveTitle('Google (stub)')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
}

const ACCEPT_TERMS = { uk: 'Прийняти й іти далі', en: 'Accept and go on' } as const

/** A person new to the service who signed up with Google is asked to accept the terms of use and the privacy policy (task 14.5): they do. */
export async function acceptTerms(page: Page, language: Language): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`/${language}/accept-terms`))
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: ACCEPT_TERMS[language] }).click()
}
