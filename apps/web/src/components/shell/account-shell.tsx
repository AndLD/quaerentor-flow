import type { JSX, ReactNode } from 'react'
import { Brand } from '@/components/brand/brand'
import { Link } from '@/i18n/navigation'
import { LanguageSwitch } from './language-switch'
import { CONTENT_ID, SkipLink } from './skip-link'

/** The layout of the account pages: the brand and the language on top, and one narrow card in the middle. */
export function AccountShell({ children }: { children: ReactNode }): JSX.Element {
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <Link href="/">
          <Brand />
        </Link>
        <LanguageSwitch />
      </header>
      <main id={CONTENT_ID} className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8">
        {children}
      </main>
    </div>
  )
}
