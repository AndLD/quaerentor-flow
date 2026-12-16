import { ActiveOutlets, type OutletsOfBots } from '../../../src/search/application/active-outlets.js'
import { type FeedReader, FeedUnread } from '../../../src/search/application/feed-reader.js'

/** A library in which no bot has an outlet. */
export const NO_OUTLETS: OutletsOfBots = { activeOf: () => Promise.resolve([]) }

export const noActiveOutlets = new ActiveOutlets(NO_OUTLETS, 'a-bot', [], {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined
})

/** Reads a feed of a stub server, which the guarded requests never reach: it is on this machine, and speaks HTTP. */
export const stubFeedReader: FeedReader = {
  read: async (address) => {
    const response = await fetch(address).catch((error: unknown) => {
      throw new FeedUnread('the stub could not be reached', { cause: error })
    })
    if (!response.ok) throw new FeedUnread(`the stub answered ${String(response.status)}`)
    return response.text()
  }
}
