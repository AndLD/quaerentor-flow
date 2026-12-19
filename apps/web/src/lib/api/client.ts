import createClient, { type Client, type ClientOptions } from 'openapi-fetch'
import type { paths } from './schema.gen'

export type ApiClient = Client<paths>

/** The client of the API: in the browser the same origin (`/api`), on the server the API's address in the private network. */
export function createApiClient(options: ClientOptions = {}): ApiClient {
  return createClient<paths>({ baseUrl: '/api', ...options })
}

/** Whether the API answers its health check. */
export async function isApiHealthy(api: ApiClient): Promise<boolean> {
  try {
    const { data } = await api.GET('/health')
    return data?.status === 'ok'
  } catch {
    return false
  }
}
