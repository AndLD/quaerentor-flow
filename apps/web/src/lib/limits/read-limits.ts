import type { Usage } from '@quaerentor/contracts'
import { createServerApi } from '@/lib/api/server-client'

/**
 * What the signed-in visitor's plan lets them do and what they have used, asked of the API on the server with their cookie, never from a
 * cache. A visitor with no session, or an API that does not answer, throws: the cabinet's layout has let in a signed-in one, so the error page shows.
 */
export async function readLimits(): Promise<Usage> {
  const api = await createServerApi()
  const { data, response } = await api.GET('/account/limits')
  if (data === undefined) throw new Error(`The API answered ${String(response.status)} to the question of the limits`)
  return data
}
