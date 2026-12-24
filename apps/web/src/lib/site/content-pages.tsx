import { CONTENT_KEY, type ContentAccessKind, type ContentKey } from '@quaerentor/contracts'
import type { Metadata } from 'next'
import type { JSX } from 'react'
import { LibraryRoute, libraryMetadata } from '@/components/bots-library/library-route'
import { SocialProjectRoute, socialProjectMetadata } from '@/components/social-project/social-project-route'
import type { SearchParams } from '@/lib/bots-library/library-query'
import { CONTENT_CATALOG, CONTENT_KIND } from './content-catalog'

/** How the page of an entry of the catalog is drawn, for a visitor who may open it, with what the address asked (a page that has no choices ignores it). */
export interface ContentPage {
  readonly render: (access: ContentAccessKind, params: SearchParams) => JSX.Element
  readonly metadata: (access: ContentAccessKind, params: SearchParams) => Promise<Metadata>
}

/** The pages of the catalog's entries by key: a page joins with its entry in the catalog and one line here. */
const PAGES: Readonly<Partial<Record<ContentKey, ContentPage>>> = {
  [CONTENT_KEY.SocialProject]: {
    render: (access) => <SocialProjectRoute access={access} />,
    metadata: socialProjectMetadata
  },
  [CONTENT_KEY.BotsLibrary]: {
    render: (access, params) => <LibraryRoute access={access} params={params} />,
    metadata: libraryMetadata
  }
}

/** The key and the page that the segments of an address (after the language) lead to, or none for an address that no entry of the catalog has. */
export function contentPageAt(segments: readonly string[]): { key: ContentKey; page: ContentPage } | null {
  const path = `/${segments.join('/')}`
  const entry = CONTENT_CATALOG.find((known) => known.kind === CONTENT_KIND.Page && known.path === path)
  const page = entry === undefined ? undefined : PAGES[entry.key]
  return entry === undefined || page === undefined ? null : { key: entry.key, page }
}
