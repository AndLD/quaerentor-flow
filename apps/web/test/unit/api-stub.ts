import type { ApiErrorCode } from '@quaerentor/contracts'

/** One request the page made: its method, its path and the JSON of its body. */
export interface Asked {
  readonly method: string
  readonly path: string
  readonly body: unknown
}

type Reply = Response | Promise<Response>

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

export const refusal = (code: ApiErrorCode, status = 422): Response => json({ code, message: 'Refused' }, status)

/** Stubs `fetch` with the answers of the routes by `METHOD /path`; an unknown route is a network failure. Returns the requests taken. */
export function stubApi(routes: Readonly<Record<string, () => Reply>>): Asked[] {
  const asked: Asked[] = []
  globalThis.fetch = (async (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url)
    const text = await request.clone().text()
    asked.push({
      method: request.method,
      path: pathname,
      body: text === '' ? undefined : (JSON.parse(text) as unknown)
    })
    const route = routes[`${request.method} ${pathname}`]
    if (route === undefined) throw new TypeError('Failed to fetch')
    return route()
  }) as typeof fetch
  return asked
}
