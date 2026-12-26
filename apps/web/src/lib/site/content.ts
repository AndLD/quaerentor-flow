import { type ContentAccessKind, type ContentKey, CONTENT_ACCESS, contentKeySchema } from '@quaerentor/contracts'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'
import { createServerApi } from '@/lib/api/server-client'
import { CONTENT_KIND, contentEntryOf } from './content-catalog'

/** The public content the visitor of a request may open, by key: an entry that is not in it does not exist for them. */
export type ContentAccessMap = ReadonlyMap<ContentKey, ContentAccessKind>

type Answered = { readonly data?: { readonly entries: readonly { key: string; access: ContentAccessKind }[] } }

/** What the API answered, as a map: no answer, or one that is not an answer, is an empty map, so that what cannot be read is hidden. */
const accessOf = ({ data }: Answered): ContentAccessMap =>
  new Map(
    (data?.entries ?? []).flatMap(({ key, access }) => {
      const known = contentKeySchema.safeParse(key)
      return known.success ? [[known.data, access] as const] : []
    })
  )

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
      .filter(([key, access]) => access === CONTENT_ACCESS.Visible && contentEntryOf(key).kind === CONTENT_KIND.Page)
      .map(([key]) => contentEntryOf(key).path)
  } catch {
    return []
  }
}

/** How the visitor may open an entry: as everyone does, as an admin previews it, or not at all. An address no entry has (no key) may be opened by no one. */
export async function readContentAccessOf(key: ContentKey | null): Promise<ContentAccessKind | null> {
  const access = await readContentAccess()
  return key === null ? null : (access.get(key) ?? null)
}

/**
 * The page of hidden content shows the not-found page, the same as a path that no page serves (no key); returns how the visitor may see it otherwise.
 * Both take the same steps, so that nothing of the answer, not even the order of its parts, tells a hidden page from an unknown address.
 */
export async function requireContent(key: ContentKey | null): Promise<ContentAccessKind> {
  const access = await readContentAccessOf(key)
  if (access === null) notFound()
  return access
}
