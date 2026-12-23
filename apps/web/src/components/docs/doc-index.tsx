import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { DOC_PAGES, type DocContent, type DocPage } from '@/lib/site/docs'
import { SITE_PATH } from '@/lib/site/pages'
import { DocNav } from './doc-nav'

/** The documentation's first page: what it holds, with a card for each page in the order to read them. */
export function DocIndex({ contents }: { contents: Readonly<Record<DocPage, DocContent>> }): JSX.Element {
  const t = useTranslations('Docs')
  const titles = Object.fromEntries(DOC_PAGES.map((page) => [page, contents[page].title])) as Record<DocPage, string>
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <DocNav current={null} titles={titles} />
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl sm:text-4xl">{t('title')}</h1>
        <p className="text-muted-foreground">{t('lead')}</p>
      </header>
      <ol className="flex flex-col gap-4">
        {DOC_PAGES.map((page, index) => (
          <li key={page}>
            <Link
              href={`${SITE_PATH.Docs}/${page}`}
              className="block rounded-lg border p-5 underline-offset-4 hover:underline"
            >
              <span className="block text-sm text-muted-foreground">{t('step', { number: index + 1 })}</span>
              <span className="block text-lg font-semibold">{contents[page].title}</span>
              <span className="block text-sm text-muted-foreground">{contents[page].summary}</span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  )
}
