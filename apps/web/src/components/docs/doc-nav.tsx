import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { DOC_PAGES, type DocPage } from '@/lib/site/docs'
import { SITE_PATH } from '@/lib/site/pages'

/** The pages of the documentation, in order, with the one shown marked; they wrap on a phone. */
export function DocNav({
  current,
  titles
}: {
  current: DocPage | null
  titles: Readonly<Record<DocPage, string>>
}): JSX.Element {
  const t = useTranslations('Docs')
  return (
    <nav aria-label={t('navLabel')}>
      <ul className="flex flex-wrap gap-2 text-sm">
        <li>
          <Link
            href={SITE_PATH.Docs}
            aria-current={current === null ? 'page' : undefined}
            className="block rounded-full border px-3 py-1 hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
          >
            {t('index')}
          </Link>
        </li>
        {DOC_PAGES.map((page) => (
          <li key={page}>
            <Link
              href={`${SITE_PATH.Docs}/${page}`}
              aria-current={current === page ? 'page' : undefined}
              className="block rounded-full border px-3 py-1 hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
            >
              {titles[page]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
