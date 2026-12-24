import { CONTENT_KEY, type ContentAccessKind, type ContentKey } from '@quaerentor/contracts'
import type { Metadata } from 'next'
import type { JSX } from 'react'
import { LibraryRoute, libraryMetadata } from '@/components/bots-library/library-route'
import { PublicBotRoute, publicBotMetadata } from '@/components/bots-library/public-bot-route'
import { SocialProjectRoute, socialProjectMetadata } from '@/components/social-project/social-project-route'
import type { SearchParams } from '@/lib/bots-library/library-query'
import { CONTENT_CATALOG, CONTENT_KIND } from './content-catalog'

/** How the page of an entry of the catalog is drawn, for a visitor who may open it, with what the address asked (a page that has no choices ignores it). */
export interface ContentPage {
  readonly render: (access: ContentAccessKind, params: SearchParams) => JSX.Element
  readonly metadata: (access: ContentAccessKind, params: SearchParams) => Promise<Metadata>
}

/** The pages of an entry: the page at its path, and the pages one segment under it (the bots of the library), each as its own entry does. */
interface ContentPages {
  readonly page: ContentPage
  /** The page at the path of the entry and one more segment, which the page reads as its id. */
  readonly under?: (segment: string) => ContentPage
}

/** The pages of the catalog's entries by key: a page joins with its entry in the catalog and one line here. */
const PAGES: Readonly<Partial<Record<ContentKey, ContentPages>>> = {
  [CONTENT_KEY.SocialProject]: {
    page: {
      render: (access) => <SocialProjectRoute access={access} />,
      metadata: socialProjectMetadata
    }
  },
  [CONTENT_KEY.BotsLibrary]: {
    page: {
      render: (access, params) => <LibraryRoute access={access} params={params} />,
      metadata: libraryMetadata
    },
    // The page of a bot is the library's own: hidden with it, previewed with it
    under: (botId) => ({
      render: (access) => <PublicBotRoute access={access} botId={botId} />,
      metadata: (access) => publicBotMetadata(access, botId)
    })
  }
}

/** What an address names as an id: the library's pages under it are of bots, whose ids are these. */
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The key and the page that the segments of an address (after the language) lead to, or none for an address that no entry of the catalog has. */
export function contentPageAt(segments: readonly string[]): { key: ContentKey; page: ContentPage } | null {
  const path = `/${segments.join('/')}`
  const pages = CONTENT_CATALOG.filter(({ kind }) => kind === CONTENT_KIND.Page)
  const exact = pages.find((known) => known.path === path)
  const page = exact === undefined ? undefined : PAGES[exact.key]?.page
  if (exact !== undefined && page !== undefined) return { key: exact.key, page }
  const last = segments.at(-1) ?? ''
  const parent = `/${segments.slice(0, -1).join('/')}`
  const under = pages.find((known) => known.path === parent)
  const child = under === undefined || !ID.test(last) ? undefined : PAGES[under.key]?.under?.(last)
  return under === undefined || child === undefined ? null : { key: under.key, page: child }
}
