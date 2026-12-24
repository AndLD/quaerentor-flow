import type { LibraryPage } from '@quaerentor/contracts'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'
import { type LibraryState, searchOf } from './library-query'

/**
 * A page of the bots library, asked of the API on the server at every request, as a visitor with no session (the library is the same for
 * everyone, and what an admin blocks leaves it at once). An API that does not answer throws, for the error page: an empty library would say something false.
 */
export async function readLibrary(state: LibraryState): Promise<LibraryPage> {
  const api = createApiClient({ baseUrl: readWebEnvironment().API_URL, cache: 'no-store' })
  const { data, response } = await api.POST('/bots-library/search', { body: searchOf(state) })
  if (data === undefined)
    throw new Error(`The API answered ${String(response.status)} to the search of the bots library`)
  return data
}
