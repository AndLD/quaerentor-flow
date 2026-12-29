import type { ReaderOfBot } from '../domain/reader.js'
import type { ReaderRepository } from './reader-repository.js'

/** The token of `Readers` among the providers. */
export const READERS = Symbol('Readers')

/**
 * The readers of a bots, for the sending of its posts (27.2), the admin page (27.3) and the page of a bot's channels (27.4). It does not ask
 * whether the owner may have readers: that is `ReaderRule`'s, asked by whoever sends.
 */
export class Readers {
  constructor(private readonly repository: ReaderRepository) {}

  /** The readers of a bot who get its posts: active, with the language of their messages, one entry for each Telegram account. */
  ofBot(botId: string): Promise<readonly ReaderOfBot[]> {
    return this.repository.activeOfBot(botId)
  }
}
