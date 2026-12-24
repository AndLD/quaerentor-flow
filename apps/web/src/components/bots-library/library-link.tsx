import { LibraryBigIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

/** The path of the bots library, which a link leads to. */
export const LIBRARY_PATH = '/bots-library'

/**
 * The link to the bots library that every header has while the page is visible (task 25.3): an icon, named for a screen reader and as a tip, so
 * that a header of a 360-pixel phone stays one row. A header renders it only for a visitor who may open the page, so its name is in no page of
 * those who may not: the words of the page are read by the server alone.
 */
export function LibraryLink({ labelled = false }: { labelled?: boolean }): JSX.Element {
  const t = useTranslations('BotsLibrary')
  return (
    <Button asChild variant="outline" size={labelled ? 'sm' : 'icon'} className={labelled ? undefined : 'size-9'}>
      <Link href={LIBRARY_PATH} aria-label={t('link')} title={t('link')} data-testid="library-link">
        <LibraryBigIcon aria-hidden="true" />
        {labelled && <span className="hidden sm:inline">{t('link')}</span>}
      </Link>
    </Button>
  )
}
