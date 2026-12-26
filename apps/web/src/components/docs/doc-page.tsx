import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { neighbours, type DocContent, type DocPage } from '@/lib/site/docs'
import { SITE_PATH } from '@/lib/site/pages'
import { DocNav } from './doc-nav'
import { DocText } from './doc-text'

/** A page of the documentation (task 14.4): the pages' navigation, its sections and the links to the pages before and after it. */
/** A pager button whose words may take two lines, so that the title of a long page never makes the page wider than a phone. */
const PAGER_BUTTON = 'h-auto min-h-9 max-w-full py-1.5 whitespace-normal'

export function DocPageView({
  page,
  content,
  titles
}: {
  page: DocPage
  content: DocContent
  titles: Readonly<Record<DocPage, string>>
}): JSX.Element {
  const t = useTranslations('Docs')
  const { previous, next } = neighbours(page)
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-8">
      <DocNav current={page} titles={titles} />
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl sm:text-4xl">{content.title}</h1>
        <p className="text-muted-foreground">
          <DocText>{content.lead}</DocText>
        </p>
      </header>
      {content.sections.map((section) => (
        <section key={section.heading} className="flex flex-col gap-3">
          <h2 className="text-xl">{section.heading}</h2>
          {section.paragraphs?.map((paragraph) => (
            <p key={paragraph}>
              <DocText>{paragraph}</DocText>
            </p>
          ))}
          {section.steps === undefined ? null : (
            <ol className="flex list-decimal flex-col gap-2 pl-6">
              {section.steps.map((step) => (
                <li key={step}>
                  <DocText>{step}</DocText>
                </li>
              ))}
            </ol>
          )}
          {section.items === undefined ? null : (
            <ul className="flex list-disc flex-col gap-2 pl-6">
              {section.items.map((item) => (
                <li key={item}>
                  <DocText>{item}</DocText>
                </li>
              ))}
            </ul>
          )}
          {section.closing?.map((paragraph) => (
            <p key={paragraph}>
              <DocText>{paragraph}</DocText>
            </p>
          ))}
        </section>
      ))}
      <nav aria-label={t('pagerLabel')} className="flex flex-wrap justify-between gap-3 border-t pt-6">
        {previous === null ? (
          <span />
        ) : (
          <Button asChild variant="outline" className={PAGER_BUTTON}>
            <Link href={`${SITE_PATH.Docs}/${previous}`} rel="prev">
              {t('previous', { title: titles[previous] })}
            </Link>
          </Button>
        )}
        {next === null ? (
          <Button asChild>
            <Link href="/app">{t('toCabinet')}</Link>
          </Button>
        ) : (
          <Button asChild className={PAGER_BUTTON}>
            <Link href={`${SITE_PATH.Docs}/${next}`} rel="next">
              {t('next', { title: titles[next] })}
            </Link>
          </Button>
        )}
      </nav>
    </article>
  )
}
