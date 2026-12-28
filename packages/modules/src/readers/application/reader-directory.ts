import type { ReaderState } from '../domain/reader.js'
import type { ReaderLanguage } from '../domain/reader-language.js'

/** Where a person stands in the admin's list: a reader's state, or `none` for an account that joined its own chat and pressed Start by no invitation. */
export type DirectoryState = ReaderState | 'none'

/** A bot a reader gets. */
export interface DirectoryBot {
  readonly id: string
  readonly name: string
  readonly language?: ReaderLanguage
}

/** A person of the admin's list: a reader, or an account with a chat of the service's bot who is no reader yet. */
export interface DirectoryPerson {
  readonly telegramId: string
  readonly nickname?: string
  readonly name: string
  readonly language: ReaderLanguage
  /** The language is the account's, since the chat is joined to one */
  readonly languageOfAccount: boolean
  readonly state: DirectoryState
  readonly wantsBack: boolean
  readonly stoppedWhileRemoved: boolean
  readonly since: Date
  readonly stateAt?: Date
  readonly bots: readonly DirectoryBot[]
  readonly account?: { readonly id: string; readonly email?: string }
}

/** The place after which the next page begins. */
export interface DirectoryCursor {
  readonly at: Date
  readonly id: string
}

export interface DirectoryQuery {
  readonly search?: string
  readonly account?: 'with' | 'without'
  readonly botId?: string
  readonly accountId?: string
  readonly state?: DirectoryState
  readonly after?: DirectoryCursor
  /** Whether the search may match the email of the account */
  readonly byEmail: boolean
  readonly limit: number
}

/** The clean-up of the records of the stopped and the removed. */
export interface ReaderCleanupSettings {
  readonly enabled: boolean
  readonly days: number
}

/** A bot an admin may give readers to. */
export interface OwnBot {
  readonly id: string
  readonly name: string
  readonly language?: ReaderLanguage
}

/** What came of an admin's change of a reader. */
export const DIRECTORY_OUTCOME = {
  Done: 'done',
  /** No such reader (or, where it is said, no such bot) */
  NotFound: 'not-found',
  /** The person is no active reader: one who stopped, was removed, or pressed Start by no invitation */
  NotActive: 'not-active',
  NotRemoved: 'not-removed',
  /** The chat is joined to an account, whose language wins */
  HasAccount: 'has-account'
} as const
export type DirectoryOutcome = (typeof DIRECTORY_OUTCOME)[keyof typeof DIRECTORY_OUTCOME]

/** The readers as the admin area keeps them: listed with the accounts beside them, and changed. */
export interface ReaderDirectory {
  list(query: DirectoryQuery): Promise<readonly DirectoryPerson[]>
  one(telegramId: string): Promise<DirectoryPerson | null>
  /** The bots of an admin that are not deleted, by name. */
  ownBots(ownerId: string): Promise<readonly OwnBot[]>
  /** The language of the pages of an account. */
  languageOf(userId: string): Promise<ReaderLanguage | null>
  /** Adds an active reader to a bot of the owner's, once. */
  addBot(telegramId: string, botId: string, ownerId: string, at: Date): Promise<DirectoryOutcome>
  /** Takes a reader out of a bot of the owner's, and of no other. */
  takeBot(telegramId: string, botId: string, ownerId: string): Promise<DirectoryOutcome>
  /** Removes an active or stopped reader; one who is removed already stays so. */
  remove(telegramId: string, at: Date): Promise<DirectoryOutcome>
  /** Brings a removed reader back: active, or stopped where they stopped while removed. */
  addBack(telegramId: string, at: Date): Promise<DirectoryOutcome>
  setLanguage(telegramId: string, language: ReaderLanguage): Promise<DirectoryOutcome>
  delete(telegramId: string): Promise<DirectoryOutcome>
  cleanup(): Promise<ReaderCleanupSettings>
  saveCleanup(settings: ReaderCleanupSettings, at: Date): Promise<void>
  /** Deletes the records of the stopped and the removed since before `cutoff`; how many. */
  deleteEnded(cutoff: Date): Promise<number>
}
