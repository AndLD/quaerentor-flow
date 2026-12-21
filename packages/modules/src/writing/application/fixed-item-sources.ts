import type { BotConfiguration } from '@quaerentor/contracts'
import type { FixedItemHeaders, FixedItemRequests, FixedItemSearch } from './fixed-items/fill-fixed-items.js'

/** What the writing stage fills the fixed items with (11.10): the guarded data requests, their secret headers, and a bot's sources. */
export interface FixedItemSources {
  readonly requests: FixedItemRequests
  readonly headers: FixedItemHeaders
  /** The bot's sources for `searches` searches of its fixed items. */
  searchOf(
    bot: { readonly userId: string; readonly botId: string },
    sources: BotConfiguration['sources'],
    searches: number
  ): Promise<FixedItemSearch>
}
