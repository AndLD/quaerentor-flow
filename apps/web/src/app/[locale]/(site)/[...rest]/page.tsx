import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import type { JSX } from 'react'
import type { SearchParams } from '@/lib/bots-library/library-query'
import { contentPageAt } from '@/lib/site/content-pages'
import { readContentAccessOf, requireContent } from '@/lib/site/content'

type Props = { params: Promise<{ rest: string[] }>; searchParams: Promise<SearchParams> }

/**
 * The pages of the public content that an admin can hide (task 14.14), and every other path of a language that no page serves. They are one route
 * on purpose: a page of its own would put its name in a folder of the route tree, and the tree is in what the server answers to everyone, so the
 * not-found page of a hidden page would differ from an unknown address's, and the unknown address's would list the page among its siblings.
 * Here a hidden page and an unknown address run the same code and answer the same.
 */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const found = contentPageAt((await params).rest)
  const access = await readContentAccessOf(found === null ? null : found.key)
  return found === null || access === null ? {} : found.page.metadata(access, await searchParams)
}

/** Not-found for a path no entry has and for an entry hidden from the visitor; the page of the entry otherwise (and the not-found page in the language). */
export default async function ContentOrUnknownPage({ params, searchParams }: Props): Promise<JSX.Element> {
  const found = contentPageAt((await params).rest)
  const access = await requireContent(found === null ? null : found.key)
  return (found ?? notFound()).page.render(access, await searchParams)
}
