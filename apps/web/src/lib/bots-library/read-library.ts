import type { LibraryPage } from '@quaerentor/contracts'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'
import { visitorAddressHeaders } from '@/lib/api/visitor-address'
import { busyOf } from './library-busy'
import { type LibraryState, searchOf } from './library-query'

/**
 * A page of the bots library, asked of the API on the server at every request, as a visitor with no session (the library is the same for
 * everyone, and what an admin blocks leaves it at once), for the address of the visitor's own request (I-198). An API that does not answer throws, for the
 * error page: an empty library would say something false; an address that asks too often throws a `LibraryBusyError`, which the page answers with a request to wait.
 */
export async function readLibrary(state: LibraryState): Promise<LibraryPage> {
  const api = createApiClient({
    baseUrl: readWebEnvironment().API_URL,
    headers: await visitorAddressHeaders(),
    cache: 'no-store'
  })
  const { data, response } = await api.POST('/bots-library/search', { body: searchOf(state) })
  const busy = busyOf(response)
  if (busy !== undefined) throw busy
  if (data === undefined)
    throw new Error(`The API answered ${String(response.status)} to the search of the bots library`)
  return data
}
