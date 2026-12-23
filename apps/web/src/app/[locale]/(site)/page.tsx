import type { Metadata } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { CONTENT_KEY } from '@quaerentor/contracts'
import { Landing } from '@/components/landing/landing'
import { DEFAULT_LOCALE, LOCALES } from '@/i18n/locales'
import { readSignUpStatus } from '@/lib/session/sign-up-status'
import { readContentAccessOf } from '@/lib/site/content'
import { landingListsOf } from '@/lib/site/landing-lists'
import { readLandingWords } from '@/lib/site/site-words'
import { readSupportUrl } from '@/lib/site/support-link'

/** What a search engine shows under the title: the promise's lead. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Site')
  return { description: t('lead') }
}

/**
 * The landing page; its main button follows the switches of the sign-up, asked at every request, its "Support us" section the setting of the
 * address, and its card of the social project whether that content is visible (task 14.14). Its texts, questions and testimonials are those an admin set (task 14.10).
 */
export default async function LandingPage(): Promise<JSX.Element> {
  const [status, supportUrl, socialProject, words, locale] = await Promise.all([
    readSignUpStatus(),
    readSupportUrl(),
    readContentAccessOf(CONTENT_KEY.SocialProject),
    readLandingWords(),
    getLocale()
  ])
  const { questions, testimonials } = landingListsOf(words, LOCALES.find((known) => known === locale) ?? DEFAULT_LOCALE)
  return (
    <Landing
      status={status}
      supportUrl={supportUrl}
      socialProject={socialProject}
      questions={questions}
      testimonials={testimonials}
    />
  )
}
