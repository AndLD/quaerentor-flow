'use client'

import { useLocale, useTranslations } from 'next-intl'
import { createContext, type JSX, type ReactNode, useContext } from 'react'
import { ReadOnlyArea } from '@/components/bots/sharing/read-only-area'
import { Link, usePathname } from '@/i18n/navigation'
import type { DraftScope } from '@/lib/bots/edited-bot'

const NO_DRAFT: DraftScope = { view: 'live', exists: false }

const ScopeContext = createContext<DraftScope>(NO_DRAFT)

/** Which settings the editor below shows, for its save button to know where it saves. */
export const useDraftScope = (): DraftScope => useContext(ScopeContext)

/**
 * The editors' frame (task 21.15): where the bot has a draft, a line at the top says which settings are shown, the draft's or the live
 * ones, and leads to the others and to what differs.
 */
export function DraftEditor({
  botId,
  scope,
  sitesNote = false,
  readOnly = false,
  children
}: {
  botId: string
  scope: DraftScope
  /** The editor changes the sites of the library at once, which the draft does not hold: said where the draft is shown. */
  sitesNote?: boolean
  /** The reader is a viewer: every setting is shown as text and nothing can be pressed (task 22.4). */
  readOnly?: boolean
  children: ReactNode
}): JSX.Element {
  const t = useTranslations('Bots.draft')
  const editing = scope.view === 'draft'
  const pathname = usePathname()
  const locale = useLocale()
  return (
    <ScopeContext.Provider value={scope}>
      {scope.exists && (
        <div role="status" className="grid gap-1 rounded-md border bg-muted/40 p-3 text-sm" data-testid="draft-banner">
          <p className="font-medium">{editing ? t('bannerDraft') : t('bannerLive')}</p>
          <div className="flex flex-wrap gap-x-4">
            {/* A page of its own, not a soft navigation: the editor below starts again from the settings it shows */}
            <a
              href={`/${locale}${pathname}${editing ? '?live=1' : ''}`}
              className="tap-line underline underline-offset-4"
              data-testid={editing ? 'to-live' : 'to-draft'}
            >
              {editing ? t('toLive') : t('toDraft')}
            </a>
            <Link href={`/app/bots/${botId}/draft`} className="tap-line underline underline-offset-4">
              {t('toChanges')}
            </Link>
          </div>
          {editing && sitesNote && <p className="text-muted-foreground">{t('sitesNote')}</p>}
        </div>
      )}
      {readOnly ? <ReadOnlyArea>{children}</ReadOnlyArea> : children}
    </ScopeContext.Provider>
  )
}
