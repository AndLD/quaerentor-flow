import { type ContentAccessKind, type ContentKey, contentEntryOf, CONTENT_ACCESS } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'
import { createServerApi } from '@/lib/api/server-client'

/** The public content the visitor of a request may open, by key: an entry that is not in it does not exist for them. */
export type ContentAccessMap = ReadonlyMap<ContentKey, ContentAccessKind>

type Answered = { readonly data?: { readonly entries: readonly { key: ContentKey; access: ContentAccessKind }[] } }

/** What the API answered, as a map: no answer, or one that is not an answer, is an empty map, so that what cannot be read is hidden. */
const accessOf = ({ data }: Answered): ContentAccessMap =>
  new Map((data?.entries ?? []).map(({ key, access }) => [key, access]))

/**
 * What the visitor of this request may open of the public content (task 14.14), asked of the API with their cookie, once a request and
 * never from an earlier one's answer, so that a switch of an admin works at once. An API that does not answer hides everything.
 */
export const readContentAccess = cache(async (): Promise<ContentAccessMap> => {
  try {
    return accessOf(await (await createServerApi()).GET('/site/content'))
  } catch {
    return new Map()
  }
})

/**
 * The paths of the pages that everyone may open, as a visitor with no session is told: for the sitemap, which never names what only an admin
 * previews, whoever asks for it.
 */
export async function readVisibleContentPaths(): Promise<string[]> {
  try {
    const api = createApiClient({ baseUrl: readWebEnvironment().API_URL, cache: 'no-store' })
    return [...accessOf(await api.GET('/site/content'))]
      .filter(([key, access]) => access === CONTENT_ACCESS.Visible && contentEntryOf(key).kind === 'page')
      .map(([key]) => contentEntryOf(key).path)
  } catch {
    return []
  }
}

/** How the visitor may open an entry: as everyone does, as an admin previews it, or not at all. */
export async function readContentAccessOf(key: ContentKey): Promise<ContentAccessKind | null> {
  return (await readContentAccess()).get(key) ?? null
}

/** The page of hidden content shows the not-found page, the same as a path that no page serves; returns how the visitor may see it otherwise. */
export async function requireContent(key: ContentKey): Promise<ContentAccessKind> {
  const access = await readContentAccessOf(key)
  if (access === null) notFound()
  return access
}
