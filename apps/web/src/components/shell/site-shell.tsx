import { CONTENT_KEY } from '@quaerentor/contracts'
import { HouseIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { Brand } from '@/components/brand/brand'
import { SupportLink } from '@/components/support/support-link'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { contentPathOf } from '@/lib/site/content-catalog'
import { LANDING_ANCHOR, SITE_PATH } from '@/lib/site/pages'
import { LanguageSwitch } from './language-switch'
import { type NavLink, SiteNav, type SiteNavEntries } from './site-nav'
import { CONTENT_ID, SkipLink } from './skip-link'

/** What of the website the visitor of the request may reach: the header shows only that, and puts the words of the rest nowhere. */
export interface SiteAccess {
  /** Whether the visitor may open the bots library (task 25.3). */
  botsLibrary: boolean
  /** Whether the visitor may open the social project's page (task 14.14). */
  socialProject: boolean
  /** Whether the landing page has its examples section (real bots marked, or a sample that is shown): the menu leads to it only then. */
  examples: boolean
  /** Whether someone is signed in: they see "Cabinet", and not the ways in. */
  signedIn: boolean
  /** Whether a new person may sign up (or join the waiting list) now. */
  signUpOpen: boolean
}

/**
 * The public site's layout: a header, the page and a footer (the footer is the layout's). The header has the brand, the navigation in its middle
 * (the menu "Services", "Pricing", "Bots library" and "Documentation", I-226), and on its right the language, "Support us" while its address is
 * set (task 14.8), and "Sign in" and "Sign up", or "Cabinet" for a person who is signed in. The words of the bots library and of the social
 * project are read here, on the server, only for a visitor who may open them: none of them is in a message that a browser is sent (task 14.14).
 */
export function SiteShell({
  children,
  supportUrl,
  access
}: {
  children: ReactNode
  supportUrl: string | null
  access: SiteAccess
}): JSX.Element {
  const site = useTranslations('Site')
  const nav = useTranslations('Site.nav')
  const landing = useTranslations('Landing')
  const library = useTranslations('BotsLibrary')
  const support = useTranslations('Support')
  const { botsLibrary, socialProject, examples, signedIn, signUpOpen } = access

  const how: NavLink = { label: landing('how.title'), href: LANDING_ANCHOR.How }
  const useCases: NavLink = { label: nav('useCases'), href: LANDING_ANCHOR.Examples }
  const entries: SiteNavEntries = {
    services: {
      label: nav('services'),
      items: examples ? [how, useCases] : [how],
      apart: socialProject
        ? { label: landing('more.social.title'), href: contentPathOf(CONTENT_KEY.SocialProject) }
        : null
    },
    links: [
      { label: nav('pricing'), href: SITE_PATH.Plans },
      ...(botsLibrary ? [{ label: library('link'), href: contentPathOf(CONTENT_KEY.BotsLibrary) }] : []),
      { label: nav('docs'), href: SITE_PATH.Docs }
    ],
    // The header has no room on a phone for "Sign up" and "Support us"; the menu holds them
    onPhone: [
      ...(!signedIn && signUpOpen ? [{ label: nav('signUp'), href: SITE_PATH.SignUp }] : []),
      ...(supportUrl === null ? [] : [{ label: support('link'), href: supportUrl, external: true }])
    ],
    labels: { navigation: nav('label'), menu: nav('menu') }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <Link href="/" className="shrink-0">
          <Brand compactOnPhone />
        </Link>
        <SiteNav entries={entries} />
        <div className="flex items-center gap-2">
          <LanguageSwitch />
          <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
            <SupportLink url={supportUrl} />
          </Button>
          {signedIn ? (
            // On a phone the icon alone, named for a screen reader and as a tip: "Persönlicher Bereich" does not fit the row beside the menu and the language
            <Button asChild size="icon" className="sm:h-8 sm:w-auto sm:px-3">
              <Link href="/app" aria-label={site('cabinet')} title={site('cabinet')}>
                <HouseIcon aria-hidden="true" />
                <span className="hidden sm:inline">{site('cabinet')}</span>
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href={SITE_PATH.SignIn}>{nav('signIn')}</Link>
              </Button>
              {signUpOpen && (
                <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
                  <Link href={SITE_PATH.SignUp}>{nav('signUp')}</Link>
                </Button>
              )}
            </>
          )}
        </div>
      </header>
      <main id={CONTENT_ID} className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        {children}
      </main>
    </div>
  )
}
