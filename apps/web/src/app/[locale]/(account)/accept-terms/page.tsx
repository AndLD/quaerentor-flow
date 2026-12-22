import { redirect } from 'next/navigation'
import type { JSX } from 'react'
import { AcceptTermsForm } from '@/components/account/accept-terms-form'
import { readLegalAcceptance } from '@/lib/legal/read-legal'
import { AREA_PATH } from '@/lib/session/areas'
import { localPathOf } from '@/lib/session/local-path'
import { readSession } from '@/lib/session/read-session'
import { SITE_PATH } from '@/lib/site/pages'

/**
 * Where a signed-in user accepts the terms of use and the privacy policy in force (task 14.5): the page after a first sign-in with Google,
 * and after a new version takes effect. Someone who has nothing to accept goes where they were going.
 */
export default async function AcceptTermsPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ next?: string }>
}): Promise<JSX.Element> {
  const { locale } = await params
  const { next } = await searchParams
  const target = localPathOf(next)
  const account = await readSession()
  if (account === null) {
    redirect(
      `/${locale}/sign-in?next=${encodeURIComponent(`${SITE_PATH.AcceptTerms}${next === undefined ? '' : `?next=${encodeURIComponent(next)}`}`)}`
    )
  }
  const legal = await readLegalAcceptance()
  if (legal === null || legal.accepted || !legal.published) redirect(`/${locale}${target ?? AREA_PATH.Cabinet}`)
  return <AcceptTermsForm next={target} />
}
