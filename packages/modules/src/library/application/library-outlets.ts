import { LIBRARY_VISIBILITY } from '@quaerentor/contracts'
import type { ActiveOutlet, OutletsOfBots } from '../../search/index.js'
import type { OutletRepository } from './outlet-repository.js'

/** The outlets of a bot's set as the search uses them in a run: those no admin rejected, each with its feed when it answers. */
export class LibraryOutlets implements OutletsOfBots {
  constructor(private readonly outlets: Pick<OutletRepository, 'ofBot'>) {}

  async activeOf(botId: string): Promise<ActiveOutlet[]> {
    return (await this.outlets.ofBot(botId))
      .filter(({ visibility }) => visibility !== LIBRARY_VISIBILITY.Rejected)
      .map(({ domain, feedUrl, found }) => ({ domain, ...(feedUrl !== null && { feedUrl }), byHand: !found }))
  }
}
