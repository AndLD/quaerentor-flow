import { SESSION_COOKIE } from '@quaerentor/contracts'
import { cookies } from 'next/headers'
import { createServerApi } from '@/lib/api/server-client'
import { LIKE_VIEWER, type LikeViewer } from './thumb'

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
