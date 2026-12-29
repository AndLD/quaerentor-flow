import {
  type CopyLandingOrder,
  landingCapacityOf,
  type LandingSettings,
  type LandingState,
  type SaveLandingList,
  SITE_LANGUAGES,
  type SiteLanguage
} from '@quaerentor/contracts'
import { failed, type Clock, type Logger, type Result, succeeded } from '@quaerentor/kernel'
import type { LandingListsStore, LandingWork } from './landing-lists-store.js'

/** The token of `LandingLists` among the providers. */
export const LANDING_LISTS = Symbol('LandingLists')

/** Why a list was not saved. */
export const LANDING_REFUSAL = {
  /** Another admin saved the list after the one who asks read it. */
  Stale: 'stale',
  /** A bot is added to a list that holds as many as the two numbers say. */
  Full: 'full',
  /** A bot that is added is not public now. */
  NotPublic: 'not-public'
} as const
export type LandingRefusal = (typeof LANDING_REFUSAL)[keyof typeof LANDING_REFUSAL]

/** Whoever tells the authors of the bots that were chosen for the landing page (the rules of the notice are the library admin's, I-200). */
export interface LandingAuthors {
  tellOfLanding(botIds: readonly string[], at: Date): Promise<void>
}

const stateOf = ({ settings, lists }: Awaited<ReturnType<LandingWork['snapshot']>>): LandingState => ({
  settings,
  lists: lists.map((list) => ({ ...list, bots: list.bots.map((bot) => ({ ...bot })) }))
})

/** What a save answers: the lists as they stood in its own transaction, and the languages whose list it wrote (the one asked, and any other that the rules wrote too). */
export interface LandingSaved {
  readonly state: LandingState
  readonly written: readonly SiteLanguage[]
}

/**
 * The bots of the landing page for each language of the website (I-234): one saved, ordered list for each language and two numbers for all of them. The lists
 * are the only place that holds an order. A save is of one whole list, against the version that the admin read, so that two admins at once lose nothing
 * silently; every other rule is held here and in the transaction of the store, and never in the pages.
 */
export class LandingLists {
  constructor(
    private readonly store: LandingListsStore,
    private readonly authors: LandingAuthors,
    private readonly clock: Clock,
    private readonly log: Pick<Logger, 'warn'>
  ) {}

  /** The two numbers and the list of each language. */
  async state(): Promise<LandingState> {
    const [settings, lists] = await Promise.all([this.store.settings(), this.store.lists()])
    return stateOf({ settings, lists })
  }

  /** Sets the two numbers. A lowered number takes no bot out of a list: the bots past it stay, and none is added until the list is within its size. */
  async saveSettings(settings: LandingSettings): Promise<LandingState> {
    await this.store.setSettings(settings, this.clock.now())
    return this.state()
  }

  /**
   * Saves one list whole: the bots sent are its content, in its order. A bot that is added must be public and the list must have room; one that is taken out or moved
   * needs neither. A bot that no list held also goes to the end of the list of its own language, if that list has room, and its author is told once (I-200).
   */
  async save(
    language: SiteLanguage,
    { version, bots }: SaveLandingList
  ): Promise<Result<LandingSaved, LandingRefusal>> {
    const at = this.clock.now()
    const done = await this.store.transaction(
      async (work): Promise<Result<{ saved: LandingSaved; first: readonly string[] }, LandingRefusal>> => {
        const lists = await work.lockAll()
        // The numbers are read once the lists are locked, so that a save never goes by numbers that are older than the lists it holds
        const settings = (await work.snapshot()).settings
        const current = lists.get(language)
        if (current === undefined || current.version !== version) return failed(LANDING_REFUSAL.Stale)
        const held = new Set(current.botIds)
        const added = bots.filter((botId) => !held.has(botId))
        if (added.length > 0) {
          if (bots.length > landingCapacityOf(settings)) return failed(LANDING_REFUSAL.Full)
          const seen = await work.publicAmong(added)
          if (added.some((botId) => !seen.has(botId))) return failed(LANDING_REFUSAL.NotPublic)
        }
        const chosenBefore = await work.heldAmong(added)
        const first = added.filter((botId) => !chosenBefore.has(botId))
        await work.write(language, bots, at)
        const alsoWritten = await this.putFirstInOwnList(work, lists, language, first, settings, at)
        await work.look(added, at)
        return succeeded({
          saved: { state: stateOf(await work.snapshot()), written: [language, ...alsoWritten] },
          first
        })
      }
    )
    if (!done.ok) return failed(done.error)
    await this.tell(done.value.first, at)
    return succeeded(done.value.saved)
  }

  /**
   * Gives the order of one list to the others: in each, the bots that it shares with this one come first, in this one's order, and a bot that only the other list
   * holds follows them in the order it had. No bot is added or taken out.
   */
  async copyOrder(
    language: SiteLanguage,
    { version }: CopyLandingOrder
  ): Promise<Result<LandingSaved, LandingRefusal>> {
    const at = this.clock.now()
    return this.store.transaction(async (work): Promise<Result<LandingSaved, LandingRefusal>> => {
      const lists = await work.lockAll()
      const source = lists.get(language)
      if (source === undefined || source.version !== version) return failed(LANDING_REFUSAL.Stale)
      const written: SiteLanguage[] = []
      for (const other of SITE_LANGUAGES) {
        const list = lists.get(other)
        if (other === language || list === undefined) continue
        const there = new Set(list.botIds)
        const ordered = [
          ...source.botIds.filter((botId) => there.has(botId)),
          ...list.botIds.filter((botId) => !source.botIds.includes(botId))
        ]
        if (ordered.some((botId, index) => botId !== list.botIds[index])) {
          await work.write(other, ordered, at)
          written.push(other)
        }
      }
      return succeeded({ state: stateOf(await work.snapshot()), written })
    })
  }

  /** The authors are told after the lists are saved, and a failure to tell never undoes a save: it is logged. */
  private async tell(botIds: readonly string[], at: Date): Promise<void> {
    if (botIds.length === 0) return
    await this.authors.tellOfLanding(botIds, at).catch((error: unknown) => {
      this.log.warn(
        { botIds, error: String(error) },
        'the authors of the bots chosen for the landing page were not told'
      )
    })
  }

  /** A bot chosen for the first time stands in the list of its own language too, when that list has room. */
  private async putFirstInOwnList(
    work: LandingWork,
    lists: Awaited<ReturnType<LandingWork['lockAll']>>,
    language: SiteLanguage,
    first: readonly string[],
    settings: LandingSettings,
    at: Date
  ): Promise<SiteLanguage[]> {
    if (first.length === 0) return []
    const languages = await work.languagesOf(first)
    const grown = new Map<SiteLanguage, string[]>()
    for (const botId of first) {
      const own = languages.get(botId)
      if (own === undefined || own === language) continue
      const list = grown.get(own) ?? [...(lists.get(own)?.botIds ?? [])]
      if (list.length >= landingCapacityOf(settings)) continue
      grown.set(own, [...list, botId])
    }
    for (const [own, botIds] of grown) await work.write(own, botIds, at)
    return [...grown.keys()]
  }
}
