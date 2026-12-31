import type { Permission } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { adminPageAt, isOpenTo } from '@/lib/admin/pages'

/** A setting that is kept on the page of the part it belongs to: the page it is on, and the section of it when the page has one. */
interface KeptElsewhere {
  /** The key of its words in `AdminDefaults.elsewhere.items`. */
  readonly key: string
  /** The page of the admin area, after `/admin`. */
  readonly path: string
  readonly anchor?: string
}

/**
 * What the page Defaults ends with (I-241): the settings that are not here because they belong to one part of the service. A task that puts a
 * setting on its part's page adds a line here and its words to the messages, and the link shows to an admin who may open that page alone.
 */
export const KEPT_ELSEWHERE: readonly KeptElsewhere[] = [
  { key: 'signup', path: '/signup' },
  { key: 'review', path: '/bots-library', anchor: 'review-settings' },
  { key: 'landingLists', path: '/bots-library', anchor: 'landing-lists' },
  { key: 'readerCleanup', path: '/readers', anchor: 'reader-cleanup' },
  { key: 'outsideSources', path: '/outside-sources' },
  { key: 'takeSources', path: '/search', anchor: 'take-sources' }
]

/** The settings that are kept elsewhere, each with a link to the page that holds it, shown to an admin who may open that page only. */
export function KeptElsewhere({ holds }: { holds: readonly Permission[] }): JSX.Element | null {
  const t = useTranslations('AdminDefaults.elsewhere')
  const shown = KEPT_ELSEWHERE.filter(({ path }) => isOpenTo(adminPageAt(path), holds))
  if (shown.length === 0) return null
  return (
    <section id="elsewhere" aria-labelledby="defaults-elsewhere" className="grid scroll-mt-4 gap-3">
      <h2 id="defaults-elsewhere" className="text-xl font-semibold">
        {t('title')}
      </h2>
      <p className="text-muted-foreground">{t('lead')}</p>
      <ul className="grid gap-2">
        {shown.map(({ key, path, anchor }) => (
          <li key={key} className="text-sm">
            <Link
              href={`/admin${path}${anchor === undefined ? '' : `#${anchor}`}`}
              className="font-medium underline underline-offset-4"
            >
              {t(`items.${key}.link`)}
            </Link>
            <span className="text-muted-foreground"> — {t(`items.${key}.what`)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
