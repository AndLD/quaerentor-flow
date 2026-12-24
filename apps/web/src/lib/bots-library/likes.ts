import { type MyLikes, SESSION_COOKIE } from '@quaerentor/contracts'
import { cookies } from 'next/headers'
import { createServerApi } from '@/lib/api/server-client'

/** Who looks at a bot's thumb: a visitor with no session, a signed-in user with what they liked, or nobody that can be told now. */
export const LIKE_VIEWER = { Visitor: 'visitor', User: 'user', Unavailable: 'unavailable' } as const

export type LikeViewer =
  | { readonly kind: typeof LIKE_VIEWER.Visitor }
  | { readonly kind: typeof LIKE_VIEWER.User; readonly likes: MyLikes }
  | { readonly kind: typeof LIKE_VIEWER.Unavailable }

const UNAUTHORIZED = 401

/**
 * What the viewer of a page of the library liked among its bots (task 25.5), asked of the API on the server with the viewer's cookie, never kept. A
 * visitor with no cookie or with an ended session is a visitor; an answer that cannot be had (a limit of requests, an account that may not ask) is
 * not told apart from nothing: the page then shows the count and no thumb to press, never a false state.
 */
export async function readLikeViewer(botIds: readonly string[]): Promise<LikeViewer> {
  const secret = (await cookies()).get(SESSION_COOKIE)?.value
  if (secret === undefined || secret === '') return { kind: LIKE_VIEWER.Visitor }
  if (botIds.length === 0) return { kind: LIKE_VIEWER.User, likes: { liked: [], own: [] } }
  try {
    const api = await createServerApi()
    const { data, response } = await api.POST('/bots-library/likes/mine', { body: { botIds: [...botIds] } })
    if (response.status === UNAUTHORIZED) return { kind: LIKE_VIEWER.Visitor }
    return data === undefined ? { kind: LIKE_VIEWER.Unavailable } : { kind: LIKE_VIEWER.User, likes: data }
  } catch {
    return { kind: LIKE_VIEWER.Unavailable }
  }
}

/** What the thumb of one bot shows the viewer. */
export const THUMB = { SignIn: 'sign-in', Press: 'press', Own: 'own', Count: 'count' } as const
export type Thumb = (typeof THUMB)[keyof typeof THUMB]

/** The thumb of a bot for the viewer, and whether they liked it already. */
export function thumbOf(viewer: LikeViewer, botId: string): { thumb: Thumb; liked: boolean } {
  switch (viewer.kind) {
    case LIKE_VIEWER.Visitor:
      return { thumb: THUMB.SignIn, liked: false }
    case LIKE_VIEWER.Unavailable:
      return { thumb: THUMB.Count, liked: false }
    case LIKE_VIEWER.User:
      return viewer.likes.own.includes(botId)
        ? { thumb: THUMB.Own, liked: false }
        : { thumb: THUMB.Press, liked: viewer.likes.liked.includes(botId) }
  }
}
