import { isJoinLink } from '@quaerentor/contracts'
import type { Clock, Logger } from '@quaerentor/kernel'
import type { BotsLibrary } from './bots-library.js'

/** The token of `ChannelJoin` among the providers. */
export const CHANNEL_JOIN = Symbol('ChannelJoin')

/** Where the presses of the buttons are kept: a number for each channel and day, and nothing about who pressed. */
export interface ChannelPressStore {
  /** One press more of the channel `destinationId` of a bot on a day (UTC, `YYYY-MM-DD`). */
  count(botId: string, destinationId: string, day: string): Promise<void>
}

/** What a visit to the button tells: the method, and the two headers that say who or what asks. Nothing of the visitor's address is read here. */
export interface Visit {
  readonly method: string
  readonly userAgent: string | undefined
  /** The `Purpose`, `Sec-Purpose` or `X-Purpose` header: a browser that fetches a page ahead of the press says so. */
  readonly purpose: string | undefined
}

/** The agents that are not a person pressing a button: crawlers, the previews of links that chats and networks make, scripts and monitors. */
const NOT_A_PERSON =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|facebot|whatsapp|slack|discord|skype|linkedin|pinterest|embedly|quora|vkshare|telegrambot|curl|wget|python|axios|node-fetch|undici|go-http-client|okhttp|java\/|libwww|httpclient|headless|lighthouse|pingdom|uptime|monitor|scrapy|feedfetcher|mediapartners|ahrefs|semrush/i

/**
 * Whether a visit is a person's press and so counts (I-243): a plain `GET` from an agent that says what it is and is not a known crawler or a preview of a
 * link, and not a fetch ahead of the press. A visit with no agent at all is a script. It is a count of presses, not of people who joined.
 */
export function isPress({ method, userAgent, purpose }: Visit): boolean {
  if (method.toUpperCase() !== 'GET') return false
  if (userAgent === undefined || userAgent.trim() === '' || NOT_A_PERSON.test(userAgent)) return false
  return purpose === undefined || !/prefetch|preview/i.test(purpose)
}

/**
 * The button that joins a channel that the owner of a public bot chose to show (I-243): finds the link stored for the channel, counts the press when it is one,
 * and gives the link to lead on to. Nothing but that stored link is ever given, never an address from the request; a bot that is not public, or a channel that
 * is not shown now, has none, and nothing is counted for it.
 */
export class ChannelJoin {
  constructor(
    private readonly library: Pick<BotsLibrary, 'channelLink'>,
    private readonly store: ChannelPressStore,
    private readonly clock: Clock,
    private readonly log: Pick<Logger, 'warn'>
  ) {}

  /** The link to send the visitor to, or nothing when there is none to lead to. */
  async join(botId: string, channelId: string, visit: Visit): Promise<string | null> {
    const link = await this.library.channelLink(botId, channelId)
    // The link is Telegram's by what the owner could save; it is held to that here again, so that nothing else is ever a place to be sent to
    if (link === null || !isJoinLink(link)) return null
    if (isPress(visit)) await this.count(botId, channelId)
    return link
  }

  /** A press that cannot be counted never keeps the visitor from the channel. */
  private async count(botId: string, channelId: string): Promise<void> {
    try {
      await this.store.count(botId, channelId, this.clock.now().toISOString().slice(0, 10))
    } catch (error) {
      this.log.warn({ botId, error: String(error) }, "A press of the button of a public bot's channel was not counted")
    }
  }
}
