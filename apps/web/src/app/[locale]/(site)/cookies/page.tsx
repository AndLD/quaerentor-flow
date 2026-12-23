import { LEGAL_DOCUMENT } from '@quaerentor/contracts'
import type { Metadata } from 'next'
import { hasLocale } from 'next-intl'
import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { LegalPage } from '@/components/legal/legal-page'
import { routing } from '@/i18n/routing'
import { readLegalNotice, readLegalPage } from '@/lib/legal/read-legal'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  return hasLocale(routing.locales, locale)
    ? { title: (await readLegalPage(LEGAL_DOCUMENT.Cookies, locale)).text.title }
    : {}
}

/** The cookie notice (task 14.11), in the page's language, with the owner the deployment names. */
export default async function CookiesPage({ params }: Props): Promise<JSX.Element> {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  const [{ owner }, view] = await Promise.all([readLegalNotice(), readLegalPage(LEGAL_DOCUMENT.Cookies, locale)])
  return <LegalPage content={view.text} version={view.version} owner={owner} />
}
