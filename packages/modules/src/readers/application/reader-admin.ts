import type { Clock } from '@quaerentor/kernel'
import { type ReaderLanguage } from '../domain/reader-language.js'
import {
  type DirectoryOutcome,
  type DirectoryPerson,
  type DirectoryQuery,
  type OwnBot,
  type ReaderCleanupSettings,
  type ReaderDirectory
} from './reader-directory.js'

/** The token of `ReaderAdmin` among the providers. */
export const READER_ADMIN = Symbol('ReaderAdmin')

/** The pass of the runner that deletes the records of the stopped and the removed, once an admin turned the clean-up on. */
export interface ReaderUpkeep {
  prune(): Promise<number>
}

/** How many days the clean-up waits at first. */
export const DEFAULT_CLEANUP_DAYS = 30

const DAY_MS = 24 * 60 * 60 * 1000

/** One page of the list, and whether there is a next one. */
export interface DirectoryPage {
  readonly people: readonly DirectoryPerson[]
  readonly next?: { readonly at: Date; readonly id: string }
}

/**
 * What an admin does with the readers (task 27.3): the list, the bots to give them to, adding to and taking out of a bot, removing and adding back,
 * the language, deleting a record, and the clean-up of the stopped and the removed. Who may is the route's (`readers.view`, `readers.manage`); a bot is
 * given to a reader by its owner alone, as a link is made for it.
 */
export class ReaderAdmin implements ReaderUpkeep {
  constructor(
    private readonly directory: ReaderDirectory,
    private readonly clock: Clock
  ) {}

  /** A page of the list, newest first; the account's email only where `emails` says the admin may read it. */
  async list(
    query: Omit<DirectoryQuery, 'limit' | 'byEmail'>,
    pageSize: number,
    emails: boolean
  ): Promise<DirectoryPage> {
    const found = await this.directory.list({ ...query, byEmail: emails, limit: pageSize + 1 })
    const page = found.slice(0, pageSize).map((person) => withoutEmail(person, emails))
    const last = page.at(-1)
    return {
      people: page,
      ...(found.length > pageSize && last !== undefined && { next: { at: last.since, id: last.telegramId } })
    }
  }

  /** A person, the account's email only where `emails` says the admin may read it. */
  async one(telegramId: string, emails: boolean): Promise<DirectoryPerson | null> {
    const person = await this.directory.one(telegramId)
    return person && withoutEmail(person, emails)
  }

  /**
   * The readers of one bot in any state, newest first, at most `limit` and whether there are more, with no email: for the bot's owner, whose page of
   * channels shows them (task 27.4). Whether the person asking owns the bot and may have readers is the route's.
   */
  async ofBot(
    botId: string,
    limit: number
  ): Promise<{ readonly people: readonly DirectoryPerson[]; readonly more: boolean }> {
    const page = await this.list({ botId }, limit, false)
    return { people: page.people, more: page.next !== undefined }
  }

  ownBots(ownerId: string): Promise<readonly OwnBot[]> {
    return this.directory.ownBots(ownerId)
  }

  languageOf(userId: string): Promise<ReaderLanguage | null> {
    return this.directory.languageOf(userId)
  }

  addBot(telegramId: string, botId: string, ownerId: string): Promise<DirectoryOutcome> {
    return this.directory.addBot(telegramId, botId, ownerId, this.clock.now())
  }

  takeBot(telegramId: string, botId: string, ownerId: string): Promise<DirectoryOutcome> {
    return this.directory.takeBot(telegramId, botId, ownerId)
  }

  remove(telegramId: string): Promise<DirectoryOutcome> {
    return this.directory.remove(telegramId, this.clock.now())
  }

  addBack(telegramId: string): Promise<DirectoryOutcome> {
    return this.directory.addBack(telegramId, this.clock.now())
  }

  setLanguage(telegramId: string, language: ReaderLanguage): Promise<DirectoryOutcome> {
    return this.directory.setLanguage(telegramId, language)
  }

  delete(telegramId: string): Promise<DirectoryOutcome> {
    return this.directory.delete(telegramId)
  }

  cleanup(): Promise<ReaderCleanupSettings> {
    return this.directory.cleanup()
  }

  async saveCleanup(settings: ReaderCleanupSettings): Promise<ReaderCleanupSettings> {
    await this.directory.saveCleanup(settings, this.clock.now())
    return settings
  }

  /** The clean-up's pass, which the runner runs each hour: nothing while the switch is off; else the records that stopped or were removed before the days. */
  async prune(): Promise<number> {
    const { enabled, days } = await this.directory.cleanup()
    if (!enabled) return 0
    return this.directory.deleteEnded(new Date(this.clock.now().getTime() - days * DAY_MS))
  }
}

function withoutEmail(person: DirectoryPerson, emails: boolean): DirectoryPerson {
  if (emails || person.account === undefined) return person
  return { ...person, account: { id: person.account.id } }
}
