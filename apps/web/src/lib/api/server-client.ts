import { SESSION_COOKIE } from '@quaerentor/contracts'
import { cookies } from 'next/headers'
import { readWebEnvironment } from '@/environment'
import { type ApiClient, createApiClient } from './client'

/** The client of the API for the server: the signed-in visitor's cookie, never a cache. */
export async function createServerApi(): Promise<ApiClient> {
  const secret = (await cookies()).get(SESSION_COOKIE)?.value ?? ''
  return createApiClient({
    baseUrl: readWebEnvironment().API_URL,
    headers: { cookie: `${SESSION_COOKIE}=${secret}` },
    cache: 'no-store'
  })
}
