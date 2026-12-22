import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { Landing } from '@/components/landing/landing'
import { readSignUpStatus } from '@/lib/session/sign-up-status'
import { readSupportUrl } from '@/lib/site/support-link'

/** What a search engine shows under the title: the promise's lead. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Site')
  return { description: t('lead') }
}

/** The landing page; its main button follows the switches of the sign-up, asked at every request, and its "Support us" section the setting of the address. */
export default async function LandingPage(): Promise<JSX.Element> {
  const [status, supportUrl] = await Promise.all([readSignUpStatus(), readSupportUrl()])
  return <Landing status={status} supportUrl={supportUrl} />
}
