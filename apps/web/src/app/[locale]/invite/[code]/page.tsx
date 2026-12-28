import type { Metadata } from 'next'
import { hasLocale } from 'next-intl'
import { notFound, redirect } from 'next/navigation'
import type { JSX } from 'react'
import { EndedInvitationCard, InvitationCard } from '@/components/readers/invitation-card'
import { localeOf } from '@/i18n/locales'
import { routing } from '@/i18n/routing'
import { invitePathOf } from '@/lib/readers/invite-path'
import { readReaderInvitation } from '@/lib/readers/read-reader-invitation'

type Props = { params: Promise<{ locale: string; code: string }> }

/** No search engine lists the page, and nothing of its address goes along with a person who leaves it: the code is a secret of the link (task 27.5). */
export function generateMetadata(): Metadata {
  return { robots: { index: false, follow: false, nocache: true }, referrer: 'no-referrer' }
}

/**
 * The page that an invitation link opens for a person with no account (task 27.5). Its language is the link's, whatever the browser says and the
 * address has: the address of another language goes to the link's own, and the visit saves no choice of language (the proxy leaves this page out of
 * the language's middleware). A link that does not work, for any reason, shows one line in the language of the address, since it has none of its own.
 */
export default async function InvitationPage({ params }: Props): Promise<JSX.Element> {
  const { locale, code } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  const opened = await readReaderInvitation(code)
  if (opened.kind !== 'working') return <EndedInvitationCard busy={opened.kind === 'busy'} />
  const language = localeOf(opened.link.language)
  if (language !== locale) redirect(invitePathOf(language, code))
  return <InvitationCard locale={locale} telegramUrl={opened.link.telegramUrl} botName={opened.link.botName} />
}
