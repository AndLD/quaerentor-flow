import type { Metadata } from 'next'
import { hasLocale } from 'next-intl'
import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { DocPageView } from '@/components/docs/doc-page'
import { routing } from '@/i18n/routing'
import { DOC_PAGES, docContent, isDocPage, type DocPage } from '@/lib/site/docs'

type Props = { params: Promise<{ locale: string; page: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, page } = await params
  if (!hasLocale(routing.locales, locale) || !isDocPage(page)) return {}
  const { title, summary } = docContent(page, locale)
  return { title, description: summary }
}

/** A page of the documentation (task 14.4), in the page's language; an address that names no page is not found. */
export default async function DocumentationPage({ params }: Props): Promise<JSX.Element> {
  const { locale, page } = await params
  if (!hasLocale(routing.locales, locale) || !isDocPage(page)) notFound()
  const titles = Object.fromEntries(DOC_PAGES.map((slug) => [slug, docContent(slug, locale).title])) as Record<
    DocPage,
    string
  >
  return <DocPageView page={page} content={docContent(page, locale)} titles={titles} />
}
