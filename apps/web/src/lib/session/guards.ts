import { ACCOUNT_ACCESS, type Account, type OwnAccess } from '@quaerentor/contracts'
import { notFound, redirect } from 'next/navigation'
import { SITE_PATH } from '@/lib/site/pages'
import { AREA_PATH, type AreaTarget, DELETION_PATH, WAITING_PATH } from './areas'
import { type AdminPage, isOpenTo } from '@/lib/admin/pages'
import { readOwnAccess } from '@/lib/admin/read-access'
import { readLegalAcceptance } from '@/lib/legal/read-legal'
import { timeZoneName } from '@/lib/settings/time-zones'
import { readSession } from './read-session'

/**
 * The signed-in account of an area's layout; a visitor with no session goes to the sign-in page, which brings them back here, and an account
 * of the waiting list to its waiting page, and one that is being deleted to the page of its deletion (task 12.18). One that has not accepted
 * the versions in force of the terms of use and of the privacy policy goes to the page where it does (task 14.5).
 */
export async function requireAccount(locale: string, area: AreaTarget): Promise<Account> {
  const account = await readSession()
  if (account === null) redirect(`/${locale}/sign-in?next=${encodeURIComponent(area)}`)
  if (account.access === ACCOUNT_ACCESS.Waiting) redirect(`/${locale}${WAITING_PATH}`)
  if (account.eraseAt !== null) redirect(`/${locale}${DELETION_PATH}`)
  // The versions of the terms of use and of the privacy policy in force are accepted, at sign-up or here (task 14.5)
  const legal = await readLegalAcceptance()
  if (legal !== null && legal.published && !legal.accepted) {
    redirect(`/${locale}${SITE_PATH.AcceptTerms}?next=${encodeURIComponent(area)}`)
  }
  return account
}

/**
 * The sign-in and sign-up pages for a visitor: a person who is signed in already goes on to where they were going, in the language of the page they
 * were on and not of their account (I-220); the language of the account stays as it is saved, for the emails and the notices.
 */
export async function leaveIfSignedIn(locale: string, next: string | null): Promise<void> {
  const account = await readSession()
  if (account === null) return
  redirect(`/${locale}${next ?? AREA_PATH.Cabinet}`)
}

/** The admin area opens for a visitor who holds a permission, which only a role gives. */
export const holdsAdminRights = (access: OwnAccess): boolean => access.permissions.length > 0

/** Whether the admin area opens for the signed-in visitor. An access that cannot be read reads as none, so that the cabinet still works. */
export async function opensAdminArea(): Promise<boolean> {
  return readOwnAccess().then(holdsAdminRights, () => false)
}

/**
 * The admin area's own check (record 0005), after the sign-in of `requireAccount`: a visitor who holds no role gets the page that does not exist,
 * and the area does not show itself. Whether the session passed the second factor is for the layout to say, which closes the area.
 */
export async function requireAdmin(locale: string): Promise<{ account: Account; access: OwnAccess }> {
  const account = await requireAccount(locale, AREA_PATH.Admin)
  const access = await readOwnAccess()
  if (!holdsAdminRights(access)) notFound()
  return { account, access }
}

/** A page of the admin area: its admin holds a permission of it and signed in with the second factor, or the page does not exist. The API refuses the same way. */
export async function requireAdminPage(locale: string, page: AdminPage): Promise<OwnAccess> {
  const { access } = await requireAdmin(locale)
  if (!access.secondFactor || !isOpenTo(page, access.permissions)) notFound()
  return access
}

/** The time zone that a page of the admin area writes its times in: the admin's own account's, under its current name (task I-132). */
export async function adminTimeZone(locale: string): Promise<string> {
  return timeZoneName((await requireAccount(locale, AREA_PATH.Admin)).timeZone)
}
