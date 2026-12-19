import { readWebEnvironment } from '@/environment'
import { createApiClient, isApiHealthy } from '@/lib/api/client'

export const dynamic = 'force-dynamic'

/** The web server can serve its pages: the API it calls answers. */
export async function GET(): Promise<Response> {
  const ready = await isApiHealthy(createApiClient({ baseUrl: readWebEnvironment().API_URL }))
  return ready ? Response.json({ status: 'ok' }) : Response.json({ status: 'unavailable' }, { status: 503 })
}
