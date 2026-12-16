import type { BotLanguage } from '@quaerentor/contracts'
import type { FeedMissing } from '@quaerentor/kernel'

/** What the search of an outlet's feed gives: its address, or why there is none. */
export type FeedSearch = { readonly feedUrl: string } | { readonly missing: FeedMissing }

/** Finds an outlet's own feed, one in `language` before any other; never throws. */
export interface FeedFinder {
  find(domain: string, language: BotLanguage): Promise<FeedSearch>
}
