import type { Usage } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/**
 * What the signed-in visitor's plan lets them do and what they have used, asked of the API on the server with their cookie, never from a
 * cache. A visitor with no session, or one the cabinet does not let in, is sent away as its layout does; an API that does not answer throws,
 * for the error page.
 */
export async function readLimits(): Promise<Usage> {
  const api = await createServerApi()
  return answerOf(await api.GET('/account/limits'), 'the limits')
}
