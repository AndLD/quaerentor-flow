import type { LandingSettings, SiteLanguage } from '@quaerentor/contracts'

/** A bot in a list of the landing page, as the admins read it. */
export interface StoredLandingBot {
  readonly botId: string
  readonly name: string
  /** Whether everyone sees it now (the one rule of the library). */
  readonly public: boolean
  /** The language of its public snapshot's settings, none when it has none or the website does not have it. */
  readonly language: SiteLanguage | null
}

/** The list of one language of the website: its bots, in order, and the version that counts its saves. */
export interface StoredLandingList {
  readonly language: SiteLanguage
  readonly version: number
  readonly bots: readonly StoredLandingBot[]
}

/** What the rules of the lists do inside one transaction, with every list locked from its first read, so that two admins at once are told apart and not mixed. */
export interface LandingWork {
  /** The two numbers and every list as they stand in this transaction: what a save answers, so that it is never another admin's. */
  snapshot(): Promise<{ readonly settings: LandingSettings; readonly lists: readonly StoredLandingList[] }>
  /** Locks all the lists, in one order, and reads them: for each language its version and its bots that are not deleted, in order. */
  lockAll(): Promise<Readonly<Record<SiteLanguage, { readonly version: number; readonly botIds: readonly string[] }>>>
  /** Which of the bots everyone sees now. */
  publicAmong(botIds: readonly string[]): Promise<ReadonlySet<string>>
  /** Which of the bots stand in some list, whatever its language. */
  heldAmong(botIds: readonly string[]): Promise<ReadonlySet<string>>
  /** The language of each bot's public snapshot, for the languages that the website has; a bot with none is not in the map. */
  languagesOf(botIds: readonly string[]): Promise<ReadonlyMap<string, SiteLanguage>>
  /** Replaces what a list holds, in the order given, and counts a save of it. */
  write(language: SiteLanguage, botIds: readonly string[], at: Date): Promise<void>
  /** An admin who puts a bot in a list has looked at the bot as it is, so it is marked by what its user changes after this (I-208). */
  look(botIds: readonly string[], at: Date): Promise<void>
}

/** The store of the landing page's lists and of its two numbers. */
export interface LandingListsStore {
  /** The two numbers; the defaults while no admin set them. */
  settings(): Promise<LandingSettings>
  setSettings(settings: LandingSettings, at: Date): Promise<void>
  /** Every language's list, in the order of the website's languages; a language that no admin saved holds no bot, at version 0. */
  lists(): Promise<readonly StoredLandingList[]>
  /** Runs `act` in one transaction. */
  transaction<Result>(act: (work: LandingWork) => Promise<Result>): Promise<Result>
}
