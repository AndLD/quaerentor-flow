import type { ApiKeyProvider } from '@quaerentor/contracts'
import { type KeyRequests, ProviderKeyCheck } from '../../src/accounts/index.js'

const ADDRESSES = { tavilyApiUrl: 'https://tavily.example', geminiApiUrl: 'https://gemini.example' }
const KEY = 'a-users-own-key-1234567890'

/** A provider that gives one answer, and what it was asked. */
function provider(status: number, body: unknown = {}): { check: ProviderKeyCheck; asked: unknown[] } {
  const asked: unknown[] = []
  const requests: KeyRequests = {
    send: ({ method, url, headers }) => {
      asked.push({ method, url: url.href, headers })
      return Promise.resolve({ status, body: typeof body === 'string' ? body : JSON.stringify(body) })
    }
  }
  return { check: new ProviderKeyCheck(requests, ADDRESSES), asked }
}

const invalid = { error: { message: 'API key not valid', details: [{ reason: 'API_KEY_INVALID' }] } }

describe('the check of a key with its provider', () => {
  it('asks the cheapest request of each, with the key in a header and never in the address', async () => {
    const tavily = provider(200, { key: { usage: 1, limit: null }, account: { plan_usage: 1, plan_limit: 1000 } })
    const gemini = provider(200, { models: [] })

    expect(await tavily.check.verdictOf('tavily', KEY)).toBe('valid')
    expect(await gemini.check.verdictOf('gemini', KEY)).toBe('valid')

    expect(tavily.asked).toEqual([
      { method: 'GET', url: 'https://tavily.example/usage', headers: { authorization: `Bearer ${KEY}` } }
    ])
    expect(gemini.asked).toEqual([
      { method: 'GET', url: 'https://gemini.example/v1beta/models?pageSize=1', headers: { 'x-goog-api-key': KEY } }
    ])
  })

  it.each<[string, ApiKeyProvider, number, unknown, string]>([
    ['a key Tavily refuses', 'tavily', 401, {}, 'refused'],
    ['a key past its limit', 'tavily', 432, {}, 'quota_used_up'],
    ["a key's own limit reached", 'tavily', 200, { key: { usage: 100, limit: 100 } }, 'quota_used_up'],
    ['a plan used up', 'tavily', 200, { account: { plan_usage: 1000, plan_limit: 1000 } }, 'quota_used_up'],
    [
      'a plan used up with pay-as-you-go left',
      'tavily',
      200,
      { account: { plan_usage: 1000, plan_limit: 1000, paygo_usage: 1, paygo_limit: 50 } },
      'valid'
    ],
    ['a key Gemini does not know', 'gemini', 400, invalid, 'refused'],
    ['another bad request of Gemini', 'gemini', 400, { error: { details: [] } }, 'unavailable'],
    ['a key Gemini forbids', 'gemini', 403, {}, 'refused'],
    ['a limit of requests', 'gemini', 429, {}, 'unavailable'],
    ['an overload', 'tavily', 503, {}, 'unavailable'],
    ['an answer that cannot be read', 'tavily', 200, 'not json', 'unavailable']
  ])('reads %s', async (_name, name, status, body, verdict) => {
    expect(await provider(status, body).check.verdictOf(name, KEY)).toBe(verdict)
  })

  it('answers unavailable, and never throws, when the request fails', async () => {
    const check = new ProviderKeyCheck({ send: () => Promise.reject(new Error(`no route for ${KEY}`)) }, ADDRESSES)

    expect(await check.verdictOf('gemini', KEY)).toBe('unavailable')
  })
})
