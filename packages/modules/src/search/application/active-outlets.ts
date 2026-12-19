import { isBlockedDomain, type Logger, outletDomainOf } from '@quaerentor/kernel'
import type { RssFeed } from '../domain/source-settings.js'

/** An outlet of a bot's set in the library, with its feed when it has one that answers. */
export interface ActiveOutlet {
  readonly domain: string
  readonly feedUrl?: string
}

/** The outlets that a bot's runs found, or its user chose, in the library, which implements it (I-43). */
export interface OutletsOfBots {
  activeOf(botId: string): Promise<readonly ActiveOutlet[]>
}

/** The token of `OutletsOfBots` among the providers: the library's runner module gives it to the search. */
export const OUTLETS_OF_BOTS = Symbol('OutletsOfBots')

/**
 * The outlets of a bot as its sources use them in a run (0.1.0's task 8.5): Tavily's preferred domains and the feeds of the `rss` source,
 * beside the bot's own. They only add to the bot's lists, so a library that cannot be read gives none, logged, and the run goes on.
 */
export class ActiveOutlets {
  constructor(
    private readonly outlets: OutletsOfBots,
    private readonly botId: string,
    private readonly blocked: readonly string[],
    private readonly log: Logger
  ) {}

  /** The bot's own domains, then the outlets' that are not among them. */
  async domains(own: readonly string[]): Promise<string[]> {
    return [...new Set([...own, ...(await this.active()).map(({ domain }) => domain)])]
  }

  /** The bot's own feeds, then the feeds of the outlets that have none among them. */
  async feeds(own: readonly RssFeed[]): Promise<RssFeed[]> {
    const named = new Set(own.map(({ domain }) => outletDomainOf(domain)))
    const found = (await this.active()).flatMap(({ domain, feedUrl }) =>
      feedUrl === undefined || named.has(domain) ? [] : [{ domain, url: feedUrl }]
    )
    return [...own, ...found]
  }

  private async active(): Promise<ActiveOutlet[]> {
    try {
      return (await this.outlets.activeOf(this.botId)).filter(({ domain }) => !isBlockedDomain(domain, this.blocked))
    } catch (error) {
      this.log.warn(
        { botId: this.botId, err: error },
        'the outlets could not be read: the run uses the lists of the bot alone'
      )
      return []
    }
  }
}
