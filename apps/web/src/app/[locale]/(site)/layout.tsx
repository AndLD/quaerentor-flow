import { CONTENT_KEY } from '@quaerentor/contracts'
import { getLocale } from 'next-intl/server'
import type { JSX, ReactNode } from 'react'
import { type Locale, localeOf } from '@/i18n/locales'
import { readLandingBots } from '@/lib/bots-library/read-landing-bots'
import { SiteShell } from '@/components/shell/site-shell'
import { readSession } from '@/lib/session/read-session'
import { readSignUpStatus } from '@/lib/session/sign-up-status'
import { readContentAccessOf } from '@/lib/site/content'
import { hasExamples } from '@/lib/site/pages'
import { readLandingWords } from '@/lib/site/site-words'
import { readSupportUrl } from '@/lib/site/support-link'

/** Whether someone is signed in. An API that does not answer is no one: the header then offers the ways in, which the pages themselves guard. */
async function isSignedIn(): Promise<boolean> {
  try {
    return (await readSession()) !== null
  } catch {
    return false
  }
}

/**
 * Whether the landing page has its examples section for this visitor: the marked bots count only while the bots library is visible to them, so
 * they are not asked for while it is not. The words are asked for at once, beside the access, so that the layout waits for one round of answers.
 */
async function examplesShown(library: Promise<unknown>, locale: Locale): Promise<boolean> {
  const words = readLandingWords()
  const bots = (await library) === null ? [] : await readLandingBots(locale)
  return hasExamples(bots.length, (await words).samplesHidden)
}

export default async function SiteLayout({ children }: { children: ReactNode }): Promise<JSX.Element> {
  const library = readContentAccessOf(CONTENT_KEY.BotsLibrary)
  const locale = localeOf(await getLocale())
  const [supportUrl, botsLibrary, socialProject, signedIn, signUp, examples] = await Promise.all([
    readSupportUrl(),
    library,
    readContentAccessOf(CONTENT_KEY.SocialProject),
    isSignedIn(),
    readSignUpStatus(),
    examplesShown(library, locale)
  ])
  return (
    <SiteShell
      supportUrl={supportUrl}
      access={{
        botsLibrary: botsLibrary !== null,
        socialProject: socialProject !== null,
        examples,
        signedIn,
        signUpOpen: signUp.open
      }}
    >
      {children}
    </SiteShell>
  )
}
