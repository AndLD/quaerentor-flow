import { API_KEY_PROVIDER, type ApiKeyProvider } from '@quaerentor/contracts'
import { ServiceKeysExhausted } from '@quaerentor/kernel'
import { z } from 'zod'
import type { KeyedRequests } from '../application/keyed-requests.js'
import type { KeyLease, ServiceKeyPool } from '../application/service-key-pool.js'
import { KEY_OUT_REASON, KEY_USE, type KeyOutReason, type KeyTokens, type KeyUse } from '../application/service-key.js'

/** What an answer says of the key that sent it: nothing, that it is rate limited for a moment, or that it is out of use. */
const BUSY = 'busy'
type Verdict = typeof BUSY | KeyOutReason | undefined

const tokenCounts = z.object({
  usageMetadata: z.object({
    promptTokenCount: z.number().default(0),
    candidatesTokenCount: z.number().default(0),
    thoughtsTokenCount: z.number().default(0)
  })
})

/** A quota of a day, as Gemini names it in a `429`: the other limits of requests pass within the minute. */
const DAILY_QUOTA = /PerDay/
const INVALID_KEY = /API_KEY_INVALID/

interface KeyedProvider {
  readonly authorize: (headers: Headers, key: string) => void
  readonly verdict: (status: number, body: string) => Verdict
  readonly tokens: (body: string) => KeyTokens
}

const NO_TOKENS: KeyTokens = { input: 0, output: 0 }

function geminiTokens(body: string): KeyTokens {
  let json: unknown
  try {
    json = JSON.parse(body)
  } catch {
    return NO_TOKENS
  }
  const parsed = tokenCounts.safeParse(json)
  if (!parsed.success) return NO_TOKENS
  const { promptTokenCount, candidatesTokenCount, thoughtsTokenCount } = parsed.data.usageMetadata
  return { input: promptTokenCount, output: candidatesTokenCount + thoughtsTokenCount }
}

const PROVIDERS: Readonly<Record<ApiKeyProvider, KeyedProvider>> = {
  [API_KEY_PROVIDER.Gemini]: {
    authorize: (headers, key) => {
      headers.set('x-goog-api-key', key)
    },
    verdict: (status, body) => {
      if (status === 401 || status === 403 || (status === 400 && INVALID_KEY.test(body))) return KEY_OUT_REASON.Refused
      if (status !== 429) return undefined
      return DAILY_QUOTA.test(body) ? KEY_OUT_REASON.Spent : BUSY
    },
    tokens: geminiTokens
  },
  [API_KEY_PROVIDER.Tavily]: {
    authorize: (headers, key) => {
      headers.set('authorization', `Bearer ${key}`)
    },
    // 432 and 433: past the limit of the key, of the plan or of the pay-as-you-go
    verdict: (status) => {
      if (status === 401) return KEY_OUT_REASON.Refused
      if (status === 432 || status === 433) return KEY_OUT_REASON.Spent
      return status === 429 ? BUSY : undefined
    },
    tokens: () => NO_TOKENS
  }
}

/**
 * Sends the requests of a test run, or of the bots of a user on the service's keys (task 13.21), with the service's keys (record 0013): each is reserved on a key's cap before it is sent, and counted with
 * what it used; a key that is refused or spent is taken out and the request goes with the next one. No answer that it returns holds a key.
 * Throws `ServiceKeysExhausted` when no key has room.
 */
export function keyedFetch(
  pool: Pick<ServiceKeyPool, 'reserve'>,
  provider: ApiKeyProvider,
  send: KeyedRequests = (url, init) => fetch(url, init),
  use: KeyUse = KEY_USE.Test
): KeyedRequests {
  const { authorize, verdict, tokens } = PROVIDERS[provider]
  return async (url, init) => {
    const tried = new Set<string>()
    let answered: Response | undefined
    for (;;) {
      const lease: KeyLease | null = await pool.reserve(provider, tried, use)
      // Every key was tried for this request: the last answer says why, and the caller's own tries go on from it
      if (lease === null) {
        if (answered !== undefined) return answered
        throw new ServiceKeysExhausted(provider)
      }
      tried.add(lease.id)
      const headers = new Headers(init.headers)
      authorize(headers, lease.key)
      const response = await send(url, { ...init, headers })
      const body = (await response.text()).replaceAll(lease.key, '[key]')
      answered = new Response(body, { status: response.status, headers: response.headers })
      if (response.ok) {
        await lease.answered(tokens(body))
        return answered
      }
      const said = verdict(response.status, body)
      if (said === undefined) return answered
      if (said !== BUSY) await lease.takeOut(said)
    }
  }
}
