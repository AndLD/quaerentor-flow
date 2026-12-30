import { createHash } from 'node:crypto'
import { DataRequestFailed } from '../../application/guarded-fetcher.js'
import type { OutsideDoor } from '../../application/outside-door.js'
import type { OutsideTally } from '../../application/outside-tally.js'
import { TAVILY_SOURCE } from '../../domain/outside-limit.js'

/** What a request to Tavily tells the door beside the `fetch` it is: the tally of the run's reading, and how long the request may take. */
export interface OutsideInit extends RequestInit {
  readonly outside?: { readonly tally?: OutsideTally; readonly timeoutMs?: number }
}

/** How long a search of Tavily may wait for its turn: a run waits for it as it does for any source (28.2). */
const TURN_WAIT_MS = 30 * 60 * 1000

/** The id of a key in the names of the turns: a hash of its header, so that the key itself is never kept anywhere but the request. */
const idOfKey = (authorization: string): string => createHash('sha256').update(authorization).digest('hex').slice(0, 16)

function headersOf(init: RequestInit): Record<string, string> {
  const headers: Record<string, string> = {}
  new Headers(init.headers).forEach((value, name) => {
    headers[name] = value
  })
  return headers
}

/**
 * A request to Tavily as a `fetch`, sent through the door (28.3): its source is `tavily`, counted for each key, and its tries are the door's, so that a key that
 * is out (401, 432, 433) is told and not tried again, and a rate limit or a failure of the server is waited for and tried again as any source's is. The request
 * carries a key, so the door lets only the main server fetch it. A status that is not a success comes back as the answer it is.
 */
export function tavilyDoorSend(door: OutsideDoor): (url: string, init: OutsideInit) => Promise<Response> {
  return async (url, init) => {
    const headers = headersOf(init)
    const authorization = headers['authorization']
    const timeout = init.outside?.timeoutMs
    const tally = init.outside?.tally
    try {
      const answer = await door.send({
        source: TAVILY_SOURCE,
        ...(authorization !== undefined && { key: idOfKey(authorization) }),
        maxWaitMs: TURN_WAIT_MS,
        ...(tally !== undefined && { tally }),
        spec: {
          method: 'POST',
          url,
          headers,
          ...(typeof init.body === 'string' && { body: JSON.parse(init.body) as Record<string, unknown> }),
          own: true,
          ...(timeout !== undefined && { timeoutMs: timeout })
        }
      })
      return new Response(answer.body, { status: answer.status, headers: { 'content-type': answer.contentType } })
    } catch (error) {
      // A status that is not a success is Tavily's answer, and says what the key is (401, 432, 433): it is told as it was
      if (error instanceof DataRequestFailed && error.status !== undefined)
        return new Response(null, { status: error.status })
      throw error
    }
  }
}
