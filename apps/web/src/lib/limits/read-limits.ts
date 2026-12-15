import { SESSION_COOKIE, type Usage } from '@quaerentor/contracts'
import { cookies } from 'next/headers'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'

/**
 * What the signed-in visitor's plan lets them do and what they have used, asked of the API on the server with their cookie, never from a
 * cache. A visitor with no session, or an API that does not answer, throws: the cabinet's layout has let in a signed-in one, so the error page shows.
 */
export async function readLimits(): Promise<Usage> {
  const secret = (await cookies()).get(SESSION_COOKIE)?.value ?? ''
  const api = createApiClient({
    baseUrl: readWebEnvironment().API_URL,
    headers: { cookie: `${SESSION_COOKIE}=${secret}` },
    cache: 'no-store'
  })
  const { data, response } = await api.GET('/account/limits')
  if (data === undefined) throw new Error(`The API answered ${String(response.status)} to the question of the limits`)
  return data
}
