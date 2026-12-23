import type { Metadata } from 'next'
import { hasLocale } from 'next-intl'
import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import { DocIndex } from '@/components/docs/doc-index'
import { messages } from '@/i18n/messages'
import { routing } from '@/i18n/routing'
import { DOC_PAGES, docContent, type DocContent, type DocPage } from '@/lib/site/docs'

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) return {}
  const { title, lead } = messages[locale].Docs
  return { title, description: lead }
}

/** The documentation's first page (task 14.4): how to set up a bot, its criteria, its template and its channels. */
export default async function DocsPage({ params }: Props): Promise<JSX.Element> {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  const contents = Object.fromEntries(DOC_PAGES.map((page) => [page, docContent(page, locale)])) as Record<
    DocPage,
    DocContent
  >
  return <DocIndex contents={contents} />
}
