import type { Metadata } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { CONTENT_KEY, CUSTOM_PLAN_ID } from '@quaerentor/contracts'
import { Landing } from '@/components/landing/landing'
import { type Locale, localeOf } from '@/i18n/locales'
import { readLandingBots } from '@/lib/bots-library/read-landing-bots'
import { readPlans } from '@/lib/plans/read-plans'
import { readSignUpStatus } from '@/lib/session/sign-up-status'
import { readContentAccessOf } from '@/lib/site/content'
import { introVideoOf } from '@/lib/site/intro-video'
import { landingListsOf } from '@/lib/site/landing-lists'
import { readLandingWords } from '@/lib/site/site-words'
import { readSupportUrl } from '@/lib/site/support-link'

/** How the visitor may open the bots library and, only while they may, the bots marked for this page: a hidden library has none on the page. The bots are the list of the page's language (I-234). */
async function readLibraryShelf(locale: Locale): Promise<{
  access: Awaited<ReturnType<typeof readContentAccessOf>>
  bots: Awaited<ReturnType<typeof readLandingBots>>
}> {
  const access = await readContentAccessOf(CONTENT_KEY.BotsLibrary)
  return { access, bots: access === null ? [] : await readLandingBots(locale) }
}

/** Whether an admin shows the card "Contact sales" (task 17.10); a page that cannot ask shows the other plans only, since a hidden card is the default. */
async function readContactSalesShown(): Promise<boolean> {
  try {
    return (await readPlans()).plans.some(({ id }) => id === CUSTOM_PLAN_ID)
  } catch {
    return false
  }
}

/** What a search engine shows under the title: the promise's lead. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Site')
  return { description: t('lead') }
}

/**
 * The landing page; its main button follows the switches of the sign-up, asked at every request, its "Support us" section the setting of the
 * address, and its cards of the social project and of the bots library whether that content is visible (task 14.14). Its texts, questions and testimonials are those an admin set (task 14.10).
 * The real bots that an admin marked stand before the samples (task 25.8), and only while the bots library is visible to the visitor; they are not asked for while it is not.
 */
export default async function LandingPage(): Promise<JSX.Element> {
  const locale = localeOf(await getLocale())
  const [status, supportUrl, socialProject, library, words, contactSalesShown] = await Promise.all([
    readSignUpStatus(),
    readSupportUrl(),
    readContentAccessOf(CONTENT_KEY.SocialProject),
    readLibraryShelf(locale),
    readLandingWords(),
    readContactSalesShown()
  ])
  const { questions, testimonials } = landingListsOf(words, locale)
  return (
    <Landing
      status={status}
      contactSalesShown={contactSalesShown}
      supportUrl={supportUrl}
      socialProject={socialProject}
      botsLibrary={library.access}
      bots={library.bots}
      samplesHidden={words.samplesHidden}
      questions={questions}
      testimonials={testimonials}
      introVideo={introVideoOf(words.introVideos, words.introPlaces, locale)}
    />
  )
}
