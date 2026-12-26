import { CONTENT_ACCESS, type ContentAccessKind } from '@quaerentor/contracts'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import type { JSX } from 'react'
import { HiddenContentNotice } from '@/components/site/hidden-content-notice'
import { isFiltered, libraryStateOf, type SearchParams } from '@/lib/bots-library/library-query'
import { readLikeViewer } from '@/lib/bots-library/likes'
import { LibraryBusyError } from '@/lib/bots-library/library-busy'
import { readLibrary } from '@/lib/bots-library/read-library'
import { LibraryBusy } from './library-busy'
import { LibraryPage } from './library-page'

/**
 * The title and the lead. The page that an admin previews is not indexed, nor is a search or a choice of filters or a page past the first: the
 * engines read the library at its own address, which the sitemap names.
 */
export async function libraryMetadata(access: ContentAccessKind, params: SearchParams): Promise<Metadata> {
  const t = await getTranslations('BotsLibrary')
  const state = libraryStateOf(params)
  const notIndexed = access === CONTENT_ACCESS.Preview || isFiltered(state) || state.page > 1
  return {
    title: t('title'),
    description: t('lead'),
    ...(notIndexed && { robots: { index: false, follow: access !== CONTENT_ACCESS.Preview } })
  }
}

/** The page of the bots library for those who may open it: under a notice for an admin who previews it. */
export async function LibraryRoute({
  access,
  params
}: {
  access: ContentAccessKind
  params: SearchParams
}): Promise<JSX.Element> {
  const state = libraryStateOf(params)
  const answer = await readLibrary(state).catch((error: unknown) => {
    if (error instanceof LibraryBusyError) return error
    throw error
  })
  if (answer instanceof LibraryBusyError) return <LibraryBusy seconds={answer.retryAfterSeconds} />
  const viewer = await readLikeViewer(answer.cards.map(({ id }) => id))
  return (
    <div className="flex flex-col gap-6">
      {access === CONTENT_ACCESS.Preview && <HiddenContentNotice />}
      <LibraryPage answer={answer} state={state} viewer={viewer} />
    </div>
  )
}
