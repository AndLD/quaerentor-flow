import type { JSX, ReactNode } from 'react'
import { Brand } from '@/components/brand/brand'
import { LibraryLink } from '@/components/bots-library/library-link'
import { Link } from '@/i18n/navigation'
import { LanguageSwitch } from './language-switch'
import { CONTENT_ID, SkipLink } from './skip-link'

/** The layout of the account pages: the brand and the language on top, and one narrow card in the middle. */
export function AccountShell({
  children,
  botsLibrary = false
}: {
  children: ReactNode
  /** Whether the visitor may open the bots library (task 25.3): its link is in the header only then. */
  botsLibrary?: boolean
}): JSX.Element {
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <Link href="/">
          <Brand />
        </Link>
        <div className="flex items-center gap-2">
          {botsLibrary && <LibraryLink labelled />}
          <LanguageSwitch />
        </div>
      </header>
      <main id={CONTENT_ID} className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8">
        {children}
      </main>
    </div>
  )
}
