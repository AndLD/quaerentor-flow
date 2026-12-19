import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { Brand } from '@/components/brand/brand'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { LanguageSwitch } from './language-switch'
import { CONTENT_ID, SkipLink } from './skip-link'

/** The public site's layout: a header, the page and a footer. */
export function SiteShell({ children }: { children: ReactNode }): JSX.Element {
  const site = useTranslations('Site')

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <Link href="/">
          <Brand />
        </Link>
        <div className="flex items-center gap-2">
          <LanguageSwitch />
          <Button asChild size="sm">
            <Link href="/app">{site('cabinet')}</Link>
          </Button>
        </div>
      </header>
      <main id={CONTENT_ID} className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        {children}
      </main>
      <footer className="border-t px-4 py-4 text-sm text-muted-foreground">{site('footer')}</footer>
    </div>
  )
}
