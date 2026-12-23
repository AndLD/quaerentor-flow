import type { Plans } from '@quaerentor/contracts'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'

/**
 * The plans the service defines with their limits, asked of the API on the server at every request, so that the page never types a number
 * the code owns. An API that does not answer throws, for the error page: a plans page without its limits would say something false.
 */
export async function readPlans(): Promise<Plans> {
  const api = createApiClient({ baseUrl: readWebEnvironment().API_URL, cache: 'no-store' })
  const { data, response } = await api.GET('/plans')
  if (data === undefined) throw new Error(`The API answered ${String(response.status)} to the question of the plans`)
  return data
}
