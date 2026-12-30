import { BING_NEWS_SOURCE, GOOGLE_NEWS_SOURCE } from '../../../../src/search/domain/outside-limit.js'
import {
  boundedTries,
  faultOfPage,
  faultOfRefusal,
  faultOfStatus,
  feedFaultOf,
  feedItemCount,
  LONGEST_NAMED_WAIT_MS,
  TRY_VERDICT,
  waitAfter
} from '../../../../src/search/domain/outside-tries.js'

const FEED = '<?xml version="1.0"?><rss version="2.0"><channel><item><title>a</title></item></channel></rss>'

describe('what a try of a request that reads from outside came to', () => {
  it.each([
    [429, undefined, TRY_VERDICT.Refused],
    [429, 90_000, TRY_VERDICT.Refused],
    [503, 90_000, TRY_VERDICT.Refused],
    [503, undefined, TRY_VERDICT.Lost],
    [500, undefined, TRY_VERDICT.Lost],
    [502, undefined, TRY_VERDICT.Lost],
    [504, undefined, TRY_VERDICT.Lost],
    [408, undefined, TRY_VERDICT.Lost],
    [401, undefined, TRY_VERDICT.Never],
    [403, undefined, TRY_VERDICT.Never],
    [404, undefined, TRY_VERDICT.Never],
    [451, undefined, TRY_VERDICT.Never],
    [400, undefined, TRY_VERDICT.Never],
    [410, undefined, TRY_VERDICT.Never]
  ])('reads the status %i with a named wait of %s as %s', (status, retryAfterMs, verdict) => {
    expect(faultOfStatus(status, retryAfterMs).verdict).toBe(verdict)
  })

  it('keeps the wait that a site named, on a 429 and on a 503 alone', () => {
    expect(faultOfStatus(429, 90_000)).toEqual({ verdict: TRY_VERDICT.Refused, status: 429, retryAfterMs: 90_000 })
    expect(faultOfStatus(500, 90_000)).toEqual({ verdict: TRY_VERDICT.Lost, status: 500 })
  })

  it('tries a time that ran out again, and never a guard’s refusal', () => {
    expect(faultOfRefusal('timeout').verdict).toBe(TRY_VERDICT.Lost)
    for (const refusal of ['not-https', 'forbidden-address', 'blocked-domain', 'too-large', 'too-many-redirects']) {
      expect(faultOfRefusal(refusal).verdict).toBe(TRY_VERDICT.Never)
    }
  })

  it('reads a page or a cut text as a refusal from Google News and from Bing News, and as a lost connection from any other source', () => {
    expect(faultOfPage('page', GOOGLE_NEWS_SOURCE)).toEqual({ verdict: TRY_VERDICT.Refused, status: 200, page: 'page' })
    expect(faultOfPage('cut', GOOGLE_NEWS_SOURCE).verdict).toBe(TRY_VERDICT.Refused)
    expect(faultOfPage('page', BING_NEWS_SOURCE).verdict).toBe(TRY_VERDICT.Refused)
    expect(faultOfPage('cut', BING_NEWS_SOURCE).verdict).toBe(TRY_VERDICT.Refused)
    expect(faultOfPage('page', 'example.com').verdict).toBe(TRY_VERDICT.Lost)
    expect(faultOfPage('cut', 'example.com').verdict).toBe(TRY_VERDICT.Lost)
  })
})

describe('what is wrong with a text that was asked as a feed', () => {
  it('finds none in a feed, an Atom feed, one with a BOM, a prolog and a trailing space, and a feed with no items', () => {
    expect(feedFaultOf('application/rss+xml', FEED)).toBeUndefined()
    expect(feedFaultOf('text/xml', '<feed xmlns="http://www.w3.org/2005/Atom"><entry/></feed>\n')).toBeUndefined()
    expect(feedFaultOf('text/xml', `\uFEFF  ${FEED}  `)).toBeUndefined()
    expect(feedFaultOf('text/html', '<rdf:RDF><item/></rdf:RDF>')).toBe('page')
    expect(feedFaultOf('application/xml', '<rss><channel><title>t</title></channel></rss>')).toBeUndefined()
  })

  it.each([
    ['a page by its type', 'text/html; charset=utf-8', FEED],
    ['a page by its start', 'text/xml', '<!DOCTYPE html><html><body>Before you continue</body></html>'],
    ['a page with an html tag', 'application/octet-stream', '<html lang="en"><head></head></html>']
  ])('finds %s', (_name, contentType, body) => {
    expect(feedFaultOf(contentType, body)).toBe('page')
  })

  it.each([
    ['a text cut before the feed ends', '<rss><channel><item><title>a</title></item><ite'],
    ['a text that is not markup', 'Too many requests'],
    ['nothing', '']
  ])('finds %s', (_name, body) => {
    expect(feedFaultOf('text/xml', body)).toBe('cut')
  })

  it('counts the items and the entries of a feed, and none in an empty feed', () => {
    expect(feedItemCount(FEED)).toBe(1)
    expect(feedItemCount('<feed><entry/><entry id="2"></entry></feed>')).toBe(2)
    expect(feedItemCount('<rss><channel><title>news</title></channel></rss>')).toBe(0)
  })
})

describe('how long to wait after a try failed', () => {
  const middle = (): number => 0.5
  const waits = (verdict: 'refused' | 'lost', tries: number[]): number[] =>
    tries.map((tried) => waitAfter({ verdict }, tried, middle))

  it('waits 30 seconds, then 2 minutes, then 4 and 8, after a refusal, with a little chance in each', () => {
    expect(waits('refused', [1, 2, 3, 4])).toEqual([30_000, 120_000, 240_000, 480_000])
    expect(waitAfter({ verdict: 'refused' }, 1, () => 0)).toBe(27_000)
    expect(waitAfter({ verdict: 'refused' }, 1, () => 0.9999999)).toBeLessThanOrEqual(33_000)
    expect(waitAfter({ verdict: 'refused' }, 2, () => 0)).toBe(108_000)
    expect(waitAfter({ verdict: 'refused' }, 4, () => 0.9999999)).toBeLessThanOrEqual(528_000)
  })

  it('waits 2 seconds, then 8, then 16 and 32, after a lost connection, exactly', () => {
    expect(waits('lost', [1, 2, 3, 4])).toEqual([2000, 8000, 16_000, 32_000])
    expect(waitAfter({ verdict: 'lost' }, 1, () => 0)).toBe(2000)
    expect(waitAfter({ verdict: 'lost' }, 1, () => 0.9999999)).toBe(2000)
  })

  it('keeps the wait that the site named, each time, up to an hour', () => {
    const named = { verdict: TRY_VERDICT.Refused, retryAfterMs: 45_000 }
    expect([1, 2, 3].map((tried) => waitAfter(named, tried, middle))).toEqual([45_000, 45_000, 45_000])
    expect(waitAfter({ ...named, retryAfterMs: 86_400_000 }, 1, middle)).toBe(LONGEST_NAMED_WAIT_MS)
  })

  it('keeps the number of tries from one to five', () => {
    expect([0, -3, 1, 3, 5, 6, 99, 2.9].map(boundedTries)).toEqual([1, 1, 1, 3, 5, 5, 5, 2])
  })
})
