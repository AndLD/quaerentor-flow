import {
  type BotLanguage,
  STARTER_SET_MAX,
  type StarterCandidates,
  type StarterRefusal,
  type StarterSearch,
  type StarterSet,
  type StarterSets
} from '@quaerentor/contracts'
import type { Clock, Result } from '@quaerentor/kernel'
import type { STARTER_NOT_FOUND } from '../../service-defaults/index.js'

/** The token of `StarterSetsOfAdmin` among the providers. */
export const STARTER_SETS_OF_ADMIN = Symbol('StarterSetsOfAdmin')

/** Why a source was not put in a set: the contract's reasons, and that the source is not one that an admin may use. */
export type StarterSourceRefusal = StarterRefusal | typeof STARTER_NOT_FOUND

/** Where the starter sets are kept (28.9). */
export interface StarterSetsStore {
  read(): Promise<StarterSet[]>
  search(search: StarterSearch): Promise<StarterCandidates['candidates']>
  saveOrder(language: BotLanguage, order: readonly string[]): Promise<Result<true, StarterRefusal>>
  saveSource(entryId: string, languages: readonly BotLanguage[], at: Date): Promise<Result<true, StarterSourceRefusal>>
}

/**
 * The starter sets of sources for the admin area (28.9): for each language, the sources a new bot in that language is given. A change is read at the next new
 * bot, so it reaches no bot that exists; every set is empty until an admin fills it.
 */
export class StarterSetsOfAdmin {
  constructor(
    private readonly store: StarterSetsStore,
    private readonly clock: Clock
  ) {}

  async read(): Promise<StarterSets> {
    return { max: STARTER_SET_MAX, sets: await this.store.read() }
  }

  async search(search: StarterSearch): Promise<StarterCandidates> {
    return { candidates: await this.store.search(search) }
  }

  /** One language's sources in a new order; those left out are taken out, and none is added. */
  reorder(language: BotLanguage, order: readonly string[]): Promise<Result<true, StarterRefusal>> {
    return this.store.saveOrder(language, order)
  }

  /** The languages whose sets one source stands in. */
  setLanguages(entryId: string, languages: readonly BotLanguage[]): Promise<Result<true, StarterSourceRefusal>> {
    return this.store.saveSource(entryId, languages, this.clock.now())
  }
}
