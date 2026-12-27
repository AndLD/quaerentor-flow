import type { Logger } from '@quaerentor/kernel'
import type { DataRequestCall } from '../../../../src/search/application/data-request-ledger.js'
import {
  type DataRequestAnswer,
  DataRequestFailed,
  type DataRequestStep,
  type GuardedFetcher
} from '../../../../src/search/application/guarded-fetcher.js'
import { DATA_REQUEST_REFUSAL, DataRequestRefused, DataRequests } from '../../../../src/search/index.js'
import { HtmlPageReader } from '../../../../src/search/infrastructure/data-requests/html-page-reader.js'

/** A fetcher that answers by address and records every step it was sent. */
class ScriptedFetcher implements GuardedFetcher {
  readonly steps: DataRequestStep[] = []
  constructor(private readonly answers: Record<string, Partial<DataRequestAnswer>>) {}

  send(step: DataRequestStep): Promise<DataRequestAnswer> {
    this.steps.push(step)
    const answer = this.answers[step.url.href] ?? { status: 404 }
    return Promise.resolve({ status: 200, contentType: '', body: '', ...answer })
  }
}

const warnings: unknown[] = []
const log: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: (fields) => {
    warnings.push(fields)
  },
  error: () => undefined
}

/** What the ledger was told of each call. */
const counted: Omit<DataRequestCall, 'at'>[] = []

const requestsOf = (fetcher: GuardedFetcher, blocked: readonly string[] = []): DataRequests =>
  new DataRequests(
    fetcher,
    { anyBlocked: (domains) => Promise.resolve(domains.some((domain) => blocked.includes(domain))) },
    new HtmlPageReader(),
    log,
    {
      record: (call) => {
        counted.push(call)
        return Promise.resolve()
      }
    }
  )

describe('the guards of the data requests before a connection', () => {
  beforeEach(() => {
    warnings.length = 0
  })

  it('refuses an address that is not HTTPS, and a redirect to one, and tells the admins by the log', async () => {
    const plain = new ScriptedFetcher({})
    await expect(
      requestsOf(plain).fetch({ method: 'GET', url: 'http://api.example.com/', headers: {} })
    ).rejects.toMatchObject({
      refusal: DATA_REQUEST_REFUSAL.NotHttps
    })
    expect(plain.steps).toHaveLength(0)
    const redirected = new ScriptedFetcher({
      'https://api.example.com/': { status: 301, location: 'http://api.example.com/' }
    })
    await expect(
      requestsOf(redirected).fetch({ method: 'GET', url: 'https://api.example.com/', headers: {} })
    ).rejects.toBeInstanceOf(DataRequestRefused)
    expect(warnings).toEqual([
      { host: 'api.example.com', refusal: 'not-https' },
      { host: 'api.example.com', refusal: 'not-https' }
    ])
  })

  it('refuses a domain of the block list and any name under it, at the first address and after a redirect', async () => {
    const fetcher = new ScriptedFetcher({
      'https://ok.example.org/': { status: 302, location: 'https://x.bad.example/' }
    })
    const requests = requestsOf(fetcher, ['bad.example'])
    await expect(requests.fetch({ method: 'GET', url: 'https://api.bad.example/', headers: {} })).rejects.toMatchObject(
      {
        refusal: DATA_REQUEST_REFUSAL.BlockedDomain
      }
    )
    await expect(requests.fetch({ method: 'GET', url: 'https://ok.example.org/', headers: {} })).rejects.toMatchObject({
      refusal: DATA_REQUEST_REFUSAL.BlockedDomain,
      host: 'x.bad.example'
    })
    expect(fetcher.steps.map((step) => step.url.href)).toEqual(['https://ok.example.org/'])
  })

  it('follows at most 5 redirects, turns a POST into a GET after a 303, and drops the headers on another origin', async () => {
    const loop = new ScriptedFetcher({ 'https://a.example/': { status: 302, location: '/' } })
    await expect(
      requestsOf(loop).fetch({ method: 'GET', url: 'https://a.example/', headers: {} })
    ).rejects.toMatchObject({
      refusal: DATA_REQUEST_REFUSAL.TooManyRedirects
    })
    expect(loop.steps).toHaveLength(6)
    const fetcher = new ScriptedFetcher({
      'https://a.example/form': { status: 303, location: '/done' },
      'https://a.example/done': { status: 308, location: 'https://b.example/end' },
      'https://b.example/end': { status: 200, body: '{"ok":true}' }
    })
    const answer = await requestsOf(fetcher).fetch({
      method: 'POST',
      url: 'https://a.example/form',
      headers: { authorization: 'Bearer k' },
      body: { a: '1' }
    })
    expect(answer.body).toBe('{"ok":true}')
    expect(fetcher.steps.map(({ method, url, headers, body }) => [method, url.href, headers, body])).toEqual([
      ['POST', 'https://a.example/form', { authorization: 'Bearer k' }, '{"a":"1"}'],
      ['GET', 'https://a.example/done', { authorization: 'Bearer k' }, undefined],
      ['GET', 'https://b.example/end', {}, undefined]
    ])
  })

  it('sends neither the headers nor the body to another origin, also after a 307 that keeps a POST, and guards the address as it was filled (I-196)', async () => {
    const fetcher = new ScriptedFetcher({
      'https://a.example/x?key=k-1': { status: 307, location: 'https://b.example/y' },
      'https://b.example/y': { status: 200, body: 'ok' }
    })
    await requestsOf(fetcher).fetch({
      method: 'POST',
      url: 'https://a.example/x?key=k-1',
      headers: { 'x-key': 'k-1' },
      body: { key: 'k-1' }
    })
    expect(fetcher.steps.map(({ method, url, headers, body }) => [method, url.href, headers, body])).toEqual([
      ['POST', 'https://a.example/x?key=k-1', { 'x-key': 'k-1' }, '{"key":"k-1"}'],
      ['POST', 'https://b.example/y', {}, undefined]
    ])
    // The address with its secret in is the one the block list and the scheme are applied to
    const blocked = new ScriptedFetcher({})
    await expect(
      requestsOf(blocked, ['a.example']).fetch({ method: 'GET', url: 'https://a.example/k-1', headers: {} })
    ).rejects.toMatchObject({ refusal: DATA_REQUEST_REFUSAL.BlockedDomain })
    expect(blocked.steps).toEqual([])
  })

  it('refuses a redirect to another origin whose address holds a key of the request, in any form, and follows one that holds none (22.2)', async () => {
    const key = 'k 1&2/3-key'
    for (const location of [
      `https://evil.example/?k=${key}`,
      `https://evil.example/?k=${encodeURIComponent(key)}`,
      `https://evil.example/${encodeURIComponent(encodeURIComponent(key))}`
    ]) {
      const fetcher = new ScriptedFetcher({
        'https://a.example/redirect': { status: 302, location },
        'https://evil.example/': { status: 200, body: 'taken' }
      })
      await expect(
        requestsOf(fetcher).fetch({ method: 'GET', url: 'https://a.example/redirect', headers: {}, keys: [key] })
      ).rejects.toMatchObject({ refusal: DATA_REQUEST_REFUSAL.ForbiddenAddress, host: 'a.example' })
      expect(fetcher.steps.map(({ url }) => url.href)).toEqual(['https://a.example/redirect'])
    }
    const clean = new ScriptedFetcher({
      'https://a.example/redirect': { status: 302, location: 'https://b.example/end' },
      'https://b.example/end': { status: 200, body: 'ok' }
    })
    expect(
      (await requestsOf(clean).fetch({ method: 'GET', url: 'https://a.example/redirect', headers: {}, keys: [key] }))
        .body
    ).toBe('ok')
  })

  it('fails a request whose answer is not 2xx or whose address cannot be read, without telling the admins', async () => {
    const requests = requestsOf(new ScriptedFetcher({}))
    await expect(requests.fetch({ method: 'GET', url: 'https://a.example/none', headers: {} })).rejects.toThrow(
      new DataRequestFailed('a.example answered 404')
    )
    await expect(requests.fetch({ method: 'GET', url: 'not an address', headers: {} })).rejects.toBeInstanceOf(
      DataRequestFailed
    )
    expect(warnings).toEqual([])
  })

  it("counts each call of the users' requests by its domain, with how it went wrong, and no call of a feed", async () => {
    counted.length = 0
    const fetcher = new ScriptedFetcher({
      'https://a.example/ok?key=secret': { status: 200 },
      'https://a.example/down': { status: 503 },
      'https://c.example/': { status: 302, location: 'https://x.bad.example/' },
      'https://f.example/feed': { status: 200 }
    })
    const requests = requestsOf(fetcher, ['bad.example'])
    const ask = (url: string, feed?: true): Promise<unknown> =>
      requests.fetch({ method: 'GET', url, headers: {}, ...(feed && { feed }) }).catch((error: unknown) => error)

    await ask('https://a.example/ok?key=secret')
    await ask('https://a.example/down')
    await ask('http://a.example/plain')
    await ask('https://c.example/')
    await ask('not an address')
    await ask('https://f.example/feed', true)
    await requests.fetch({ method: 'GET', url: 'https://f.example/feed', headers: {}, own: true })

    expect(counted).toEqual([
      { host: 'a.example' },
      { host: 'a.example', problem: { kind: 'failed', reason: 'status', status: 503 } },
      { host: 'a.example', problem: { kind: 'refused', reason: 'not-https' } },
      { host: 'x.bad.example', problem: { kind: 'refused', reason: 'blocked-domain' } }
    ])
  })

  it('reads the text of the first match of a selector, and nothing for no match or a selector it cannot read', () => {
    const requests = requestsOf(new ScriptedFetcher({}))
    const page = '<ul><li class="rate">41,5</li><li class="rate">42</li></ul>'
    expect(requests.textAt(page, 'li.rate')).toBe('41,5')
    expect(requests.textAt(page, 'p')).toBeUndefined()
    expect(requests.textAt(page, '[[[')).toBeUndefined()
  })
})

describe('the limit of an answer', () => {
  it("is a data request's, or a feed's when the service reads one (I-49)", async () => {
    const fetcher = new ScriptedFetcher({ 'https://a.example/': {} })
    const requests = requestsOf(fetcher)

    await requests.fetch({ method: 'GET', url: 'https://a.example/', headers: {} })
    await requests.fetch({ method: 'GET', url: 'https://a.example/', headers: {}, feed: true })

    expect(fetcher.steps.map((step) => step.maxAnswerBytes)).toEqual([1024 * 1024, 10 * 1024 * 1024])
  })
})
