import type { BotLanguage } from '@quaerentor/contracts'
import { FEED_MISSING } from '@quaerentor/kernel'
import { HttpStatus } from '../../http/index.js'
import { DataRequestFailed, type DataRequests, feedItemsOf } from '../../search/index.js'
import type { FeedFinder, FeedSearch } from '../application/feed-finder.js'
import { feedAddressesOf, sectionOf } from './feed-addresses.js'
import { areTitlesIn } from './feed-language.js'

/** The answers by which a site says it will not serve this request: no right to it, a rate limit, or a legal block. */
const REFUSAL_STATUSES: ReadonlySet<number> = new Set([
  HttpStatus.Unauthorized,
  HttpStatus.Forbidden,
  HttpStatus.TooManyRequests,
  HttpStatus.UnavailableForLegalReasons
])

/** What a request got: the text of the answer, if it gave one, and whether the site refused. */
interface Answer {
  readonly text?: string
  readonly refused: boolean
}

/** An address that answered with a feed. */
interface Feed {
  readonly address: string
  readonly items: number
  readonly inLanguage: boolean
}

/** The feed to take: one in the language before any other, then the one with the most items, then the one asked first. */
const bestOf = (feeds: readonly Feed[]): Feed | undefined =>
  [...feeds].sort(
    (first, second) => Number(second.inLanguage) - Number(first.inLanguage) || second.items - first.items
  )[0]

/**
 * Finds an outlet's own feed as 0.1.0 does (its task 8.5 and issue I-20), through the guarded requests (11.10): it asks every address its
 * homepage names and the usual paths, also when the homepage cannot be read, and, when none of the feeds found is in the bot's language, the
 * same paths in the site's section of the language. Of those that answer with a feed it takes the one in the language with the most items.
 * Each address is asked once through the door, which tries a lost connection again by its one rule; a refusal of the site is told, never worked around.
 */
export class HomepageFeedFinder implements FeedFinder {
  constructor(private readonly requests: Pick<DataRequests, 'fetch'>) {}

  async find(domain: string, language: BotLanguage): Promise<FeedSearch> {
    const home = `https://${domain}/`
    const page = await this.get(home, 'page')
    const { named, guessed } = feedAddressesOf(page.text, home, language)
    let refused = page.refused
    const feeds: Feed[] = []
    const ask = async (address: string): Promise<Answer> => {
      const answer = await this.get(address, 'feed')
      const feed = answer.text === undefined ? undefined : feedAt(address, answer.text, language)
      if (feed !== undefined) feeds.push(feed)
      return answer
    }
    for (const address of named) refused = (await ask(address)).refused || refused
    // A refused guess says nothing: some sites refuse every path they do not have
    for (const address of guessed) await ask(address)
    if (!feeds.some(({ inLanguage }) => inLanguage)) {
      const asked = new Set([...named, ...guessed])
      for (const address of feeds.map((feed) => sectionOf(feed.address, language))) {
        if (address !== undefined && !asked.has(address)) await ask(address)
      }
    }
    const best = bestOf(feeds)
    if (best !== undefined) return { feedUrl: best.address }
    return { missing: refused ? FEED_MISSING.Refused : FEED_MISSING.None }
  }

  /** The answer at `address`; one that cannot be read, or that a guard stopped, has no text. */
  private async get(address: string, kind: 'page' | 'feed'): Promise<Answer> {
    try {
      const request = { method: 'GET', url: address, headers: {}, feed: kind === 'feed', own: true } as const
      return { text: (await this.requests.fetch(request)).body, refused: false }
    } catch (error) {
      const status = error instanceof DataRequestFailed ? error.status : undefined
      return { refused: status !== undefined && REFUSAL_STATUSES.has(status) }
    }
  }
}

function feedAt(address: string, text: string, language: BotLanguage): Feed | undefined {
  try {
    const titles = feedItemsOf(text).map(({ title }) => title ?? '')
    return { address, items: titles.length, inLanguage: areTitlesIn(titles, language) }
  } catch {
    // A page of another kind, or a feed cut short
    return undefined
  }
}
