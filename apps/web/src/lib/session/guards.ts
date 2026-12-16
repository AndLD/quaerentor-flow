import { ACCOUNT_ACCESS, type Account } from '@quaerentor/contracts'
import { redirect } from 'next/navigation'
import { LOCALES } from '@/i18n/locales'
import { AREA_PATH, type AreaPath, DELETION_PATH, WAITING_PATH } from './areas'
import { readSession } from './read-session'

/**
 * The signed-in account of an area's layout; a visitor with no session goes to the sign-in page, which brings them back here, and an account
 * of the waiting list to its waiting page, and one that is being deleted to the page of its deletion (task 12.18).
 */
export async function requireAccount(locale: string, area: AreaPath): Promise<Account> {
  const account = await readSession()
  if (account === null) redirect(`/${locale}/sign-in?next=${encodeURIComponent(area)}`)
  if (account.access === ACCOUNT_ACCESS.Waiting) redirect(`/${locale}${WAITING_PATH}`)
  if (account.eraseAt !== null) redirect(`/${locale}${DELETION_PATH}`)
  return account
}

/** The sign-in and sign-up pages for a visitor: a person who is signed in already goes on to where they were going, in their own language. */
export async function leaveIfSignedIn(locale: string, next: string | null): Promise<void> {
  const account = await readSession()
  if (account === null) return
  const language = LOCALES.find((known) => known === account.language) ?? locale
  redirect(`/${language}${next ?? AREA_PATH.Cabinet}`)
}
