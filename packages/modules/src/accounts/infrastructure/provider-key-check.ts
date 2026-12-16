import { API_KEY_PROVIDER, type ApiKeyProvider } from '@quaerentor/contracts'
import { z } from 'zod'
import { API_KEY_VERDICT, type ApiKeyCheck, type ApiKeyVerdict } from '../application/api-key-check.js'

/** One request to a provider, sent by the guarded requests (11.10): a time limit, a size limit and the guard of addresses. */
export interface KeyRequests {
  send(step: {
    readonly method: 'GET'
    readonly url: URL
    readonly headers: Readonly<Record<string, string>>
    readonly signal: AbortSignal
  }): Promise<{ readonly status: number; readonly body: string }>
}

export interface ProviderAddresses {
  readonly tavilyApiUrl: string
  readonly geminiApiUrl: string
}

const TIMEOUT_MS = 10_000
/** Tavily's answers to a request past the limit of the key, of the plan or of the pay-as-you-go. */
const TAVILY_LIMITS = [432, 433]
const REFUSALS = [401, 403]
const BAD_REQUEST = 400

const limit = z.number().nullable().optional()

/** Tavily's usage of a key and of its account. */
const usageAnswer = z.object({
  key: z.object({ usage: limit, limit }).optional(),
  account: z.object({ plan_usage: limit, plan_limit: limit, paygo_usage: limit, paygo_limit: limit }).optional()
})

/** Gemini's reason of a key it does not know, which it answers with a 400. */
const invalidKeyAnswer = z.object({
  error: z.object({ details: z.array(z.object({ reason: z.string().optional() })) })
})
const INVALID_KEY_REASON = 'API_KEY_INVALID'

const reached = (usage: number | null | undefined, most: number | null | undefined): boolean =>
  typeof usage === 'number' && typeof most === 'number' && usage >= most

/** Whether Tavily's usage says that no more credit is left to the key: its own limit, or the plan's with no pay-as-you-go left. */
function usedUp(body: string): boolean {
  const { key, account } = usageAnswer.parse(JSON.parse(body))
  if (reached(key?.usage, key?.limit)) return true
  if (!reached(account?.plan_usage, account?.plan_limit)) return false
  return !((account?.paygo_limit ?? 0) > (account?.paygo_usage ?? 0))
}

function namesInvalidKey(body: string): boolean {
  const parsed = invalidKeyAnswer.safeParse(JSON.parse(body))
  return parsed.success && parsed.data.error.details.some(({ reason }) => reason === INVALID_KEY_REASON)
}

interface ProviderCheck {
  readonly url: (addresses: ProviderAddresses) => string
  readonly headers: (key: string) => Readonly<Record<string, string>>
  readonly verdict: (status: number, body: string) => ApiKeyVerdict
}

/** The verdicts that every provider's status gives. */
function commonVerdict(status: number): ApiKeyVerdict {
  return REFUSALS.includes(status) ? API_KEY_VERDICT.Refused : API_KEY_VERDICT.Unavailable
}

const ok = (status: number): boolean => status >= 200 && status < 300

/** The cheapest request of each provider that proves a key: neither uses a credit of a search or a token of the model. */
const CHECKS: Readonly<Record<ApiKeyProvider, ProviderCheck>> = {
  [API_KEY_PROVIDER.Tavily]: {
    url: ({ tavilyApiUrl }) => `${tavilyApiUrl}/usage`,
    headers: (key) => ({ authorization: `Bearer ${key}` }),
    verdict: (status, body) => {
      if (TAVILY_LIMITS.includes(status)) return API_KEY_VERDICT.QuotaUsedUp
      if (!ok(status)) return commonVerdict(status)
      return usedUp(body) ? API_KEY_VERDICT.QuotaUsedUp : API_KEY_VERDICT.Valid
    }
  },
  [API_KEY_PROVIDER.Gemini]: {
    url: ({ geminiApiUrl }) => `${geminiApiUrl}/v1beta/models?pageSize=1`,
    headers: (key) => ({ 'x-goog-api-key': key }),
    verdict: (status, body) => {
      if (ok(status)) return API_KEY_VERDICT.Valid
      if (status === BAD_REQUEST && namesInvalidKey(body)) return API_KEY_VERDICT.Refused
      return commonVerdict(status)
    }
  }
}

/** The check of a key with its provider, at an address of the service's own: the key goes in a header, never in the address. */
export class ProviderKeyCheck implements ApiKeyCheck {
  constructor(
    private readonly requests: KeyRequests,
    private readonly addresses: ProviderAddresses
  ) {}

  async verdictOf(provider: ApiKeyProvider, key: string): Promise<ApiKeyVerdict> {
    const check = CHECKS[provider]
    try {
      const { status, body } = await this.requests.send({
        method: 'GET',
        url: new URL(check.url(this.addresses)),
        headers: check.headers(key),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      return check.verdict(status, body)
    } catch {
      return API_KEY_VERDICT.Unavailable
    }
  }
}
