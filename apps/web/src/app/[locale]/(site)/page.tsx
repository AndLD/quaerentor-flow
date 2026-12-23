import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { CONTENT_KEY } from '@quaerentor/contracts'
import { Landing } from '@/components/landing/landing'
import { readSignUpStatus } from '@/lib/session/sign-up-status'
import { readContentAccessOf } from '@/lib/site/content'
import { readSupportUrl } from '@/lib/site/support-link'

/** What a search engine shows under the title: the promise's lead. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Site')
  return { description: t('lead') }
}

/**
 * The landing page; its main button follows the switches of the sign-up, asked at every request, its "Support us" section the setting of the
 * address, and its card of the social project whether that content is visible (task 14.14).
 */
export default async function LandingPage(): Promise<JSX.Element> {
  const [status, supportUrl, socialProject] = await Promise.all([
    readSignUpStatus(),
    readSupportUrl(),
    readContentAccessOf(CONTENT_KEY.SocialProject)
  ])
  return <Landing status={status} supportUrl={supportUrl} socialProject={socialProject} />
}
