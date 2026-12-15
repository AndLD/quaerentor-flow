import { type Account, SESSION_COOKIE } from '@quaerentor/contracts'
import { cookies } from 'next/headers'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'

const UNAUTHORIZED = 401

/**
 * Who is signed in, asked of the API on the server with the visitor's cookie, never from a cache. No one when there is no cookie or the API
 * says the session is over. An API that does not answer, or answers anything else, throws: the error page shows, never a signed-out state.
 */
export async function readSession(): Promise<Account | null> {
  const secret = (await cookies()).get(SESSION_COOKIE)?.value
  if (secret === undefined || secret === '') return null
  const api = createApiClient({
    baseUrl: readWebEnvironment().API_URL,
    headers: { cookie: `${SESSION_COOKIE}=${secret}` },
    cache: 'no-store'
  })
  const { data, response } = await api.GET('/account')
  if (response.status === UNAUTHORIZED) return null
  if (data === undefined)
    throw new Error(`The API answered ${String(response.status)} to the question who is signed in`)
  return data
}
