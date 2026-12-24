import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { Brand } from '@/components/brand/brand'
import { LibraryLink } from '@/components/bots-library/library-link'
import { SupportLink } from '@/components/support/support-link'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { LanguageSwitch } from './language-switch'
import { CONTENT_ID, SkipLink } from './skip-link'

/** The public site's layout: a header (with the link to the bots library while it is visible, and the "Support us" link while its address is set, task 14.8), the page and a footer. */
export function SiteShell({
  children,
  supportUrl,
  botsLibrary = false
}: {
  children: ReactNode
  supportUrl: string | null
  /** Whether the visitor may open the bots library (task 25.3): its link is in the header only then. */
  botsLibrary?: boolean
}): JSX.Element {
  const site = useTranslations('Site')

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <Link href="/">
          <Brand />
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {botsLibrary && <LibraryLink labelled />}
          <LanguageSwitch />
          <Button asChild variant="outline" size="sm">
            <SupportLink url={supportUrl} />
          </Button>
          <Button asChild size="sm">
            <Link href="/app">{site('cabinet')}</Link>
          </Button>
        </div>
      </header>
      <main id={CONTENT_ID} className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        {children}
      </main>
    </div>
  )
}
