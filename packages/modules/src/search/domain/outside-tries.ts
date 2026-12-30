import { DATA_REQUEST_REFUSAL } from './data-request.js'
import { BING_NEWS_SOURCE, GOOGLE_NEWS_SOURCE, MAX_TRIES, MIN_TRIES } from './outside-limit.js'

// The tries of the requests that read from outside (record 0015, task 28.2): one rule for every source, kept at the door.

/** How long a run may wait for one source in all, after refusals and failures; the wait for a turn is never counted. */
export const PATIENCE_MS = 10 * 60 * 1000
/** A source ends for the run after this many failed searches in a row. */
export const FAILED_SEARCHES_IN_A_ROW = 3
/** The longest pause that a site may name for a source: a longer one is cut to it, so that a hostile or mistaken header cannot stop a source for a day. */
export const LONGEST_NAMED_WAIT_MS = 60 * 60 * 1000
/** How much a wait that the site did not name is drawn off its number, up and down. */
const CHANCE_OF_A_WAIT = 0.1

/** After a refusal the first waits are 30 seconds and 2 minutes, then each is twice the one before: 4 and 8 minutes. */
const REFUSAL_WAITS_MS: readonly number[] = [30_000, 120_000]
/** After a lost connection, a timeout or another 5xx: 2 and 8 seconds, then 16 and 32. */
const LOST_WAITS_MS: readonly number[] = [2000, 8000]

/** What a try came to: what the door does next. */
export const TRY_VERDICT = {
  /** A site refused (429, or a 503 that names a wait): the source is paused at the address for every bot. */
  Refused: 'refused',
  /** No answer, or one that is not usable: tried again after a short wait. */
  Lost: 'lost',
  /** The site said no, or a guard did: never tried again. */
  Never: 'never'
} as const
export type TryVerdict = (typeof TRY_VERDICT)[keyof typeof TRY_VERDICT]

/** What a try that did not end in an answer told, as the door reads it: its kind, and the wait that the site named. */
export interface TryFault {
  readonly verdict: TryVerdict
  readonly retryAfterMs?: number
  /** The status of the answer, when there was one. */
  readonly status?: number
  /** Said when the answer was a success that is not what was asked for. */
  readonly page?: FeedFault
}

/** A success that is not a feed: a web page, or a text that was cut. */
export const FEED_FAULT = { Page: 'page', Cut: 'cut' } as const
export type FeedFault = (typeof FEED_FAULT)[keyof typeof FEED_FAULT]

/** The statuses by which a site said no: never tried again. */
const SAID_NO: ReadonlySet<number> = new Set([401, 403, 404, 451])

/** The verdict of a failed answer by its status; `retryAfterMs` is the wait that the site named. */
export function faultOfStatus(status: number, retryAfterMs: number | undefined): TryFault {
  const named = retryAfterMs === undefined ? {} : { retryAfterMs }
  if (status === 429) return { verdict: TRY_VERDICT.Refused, status, ...named }
  if (status === 503) {
    return retryAfterMs === undefined
      ? { verdict: TRY_VERDICT.Lost, status }
      : { verdict: TRY_VERDICT.Refused, status, ...named }
  }
  if (SAID_NO.has(status)) return { verdict: TRY_VERDICT.Never, status }
  if (status === 408 || (status >= 500 && status <= 599)) return { verdict: TRY_VERDICT.Lost, status }
  return { verdict: TRY_VERDICT.Never, status }
}

/** The verdict of a request that ended in a guard's refusal: only the time that ran out is tried again. */
export function faultOfRefusal(refusal: string): TryFault {
  return { verdict: refusal === DATA_REQUEST_REFUSAL.Timeout ? TRY_VERDICT.Lost : TRY_VERDICT.Never }
}

/** The verdict of a success that is a page or a cut text: from a source where it means a refusal, as a 429; from any other, as a lost connection. */
export function faultOfPage(page: FeedFault, source: string): TryFault {
  return { verdict: refusalByPage(source) ? TRY_VERDICT.Refused : TRY_VERDICT.Lost, status: 200, page }
}

/** The sources whose page in place of a feed is a refusal: Google News answers so when it will not answer (a page that asks for a consent, or a proof of a person), and Bing News, an unofficial feed too, is taken to do the same. */
function refusalByPage(source: string): boolean {
  return source === GOOGLE_NEWS_SOURCE || source === BING_NEWS_SOURCE
}

const FEED_ENDS = /<\/(?:rss|feed|rdf:rdf)\s*>\s*$/i
const HTML_STARTS = /^(?:<!doctype\s+html|<html[\s>])/i

/** What is wrong with the text that was asked as a feed, if anything: a web page, or a text that ends before its feed does. */
export function feedFaultOf(contentType: string, body: string): FeedFault | undefined {
  const text = body.replace(/^\uFEFF/, '').trim()
  if (/html/i.test(contentType) || HTML_STARTS.test(text)) return FEED_FAULT.Page
  if (!text.startsWith('<') || !FEED_ENDS.test(text)) return FEED_FAULT.Cut
  return undefined
}

/** How many items a feed holds, counted as they open: a feed with none is a true answer, which is counted and not tried again. */
export function feedItemCount(body: string): number {
  return body.match(/<(?:item|entry)[\s>/]/gi)?.length ?? 0
}

/**
 * How long to wait after the `tried`th try (counted from 1) failed with this fault, by the one rule. A refusal that names a wait waits as
 * named, up to an hour; any other refusal 30 seconds and then 2 minutes, a lost connection 2 and 8 seconds, and from the third on each wait is
 * twice the one before. The waits that the site did not name are drawn within a tenth up or down by `chance` in [0, 1), so that bots that were
 * refused together do not come back together.
 */
export function waitAfter(fault: TryFault, tried: number, chance: () => number): number {
  if (fault.verdict === TRY_VERDICT.Refused && fault.retryAfterMs !== undefined) {
    return Math.min(fault.retryAfterMs, LONGEST_NAMED_WAIT_MS)
  }
  const steps = fault.verdict === TRY_VERDICT.Refused ? REFUSAL_WAITS_MS : LOST_WAITS_MS
  const last = steps.length - 1
  const base = (steps[Math.min(tried - 1, last)] as number) * 2 ** Math.max(0, tried - 1 - last)
  // A wait of a lost connection is exact: it is short, and no site is told apart by it
  if (fault.verdict !== TRY_VERDICT.Refused) return base
  return Math.round(base * (1 - CHANCE_OF_A_WAIT + 2 * CHANCE_OF_A_WAIT * chance()))
}

/** The number of tries kept in its bounds. */
export function boundedTries(tries: number): number {
  return Math.min(MAX_TRIES, Math.max(MIN_TRIES, Math.trunc(tries)))
}
