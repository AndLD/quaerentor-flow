import type {
  DestinationTokenRepository,
  StoredToken
} from '../../src/bots/application/destination-token-repository.js'

/** The store of the destinations' tokens in memory, with the rules of its port. */
export class MemoryTokens implements DestinationTokenRepository {
  readonly tokens = new Map<string, StoredToken>()

  private static key(botId: string, destinationId: string): string {
    return `${botId}/${destinationId}`
  }

  save(token: StoredToken): Promise<boolean> {
    this.tokens.set(MemoryTokens.key(token.botId, token.destinationId), { ...token, ownerId: undefined })
    return Promise.resolve(true)
  }

  delete(botId: string, destinationId: string): Promise<boolean> {
    return Promise.resolve(this.tokens.delete(MemoryTokens.key(botId, destinationId)))
  }

  copiesOf(telegramBotId: string): Promise<{ botId: string; destinationId: string }[]> {
    const copies = [...this.tokens.values()].filter((token) => token.telegramBotId === telegramBotId)
    return Promise.resolve(copies.map(({ botId, destinationId }) => ({ botId, destinationId })))
  }

  deleteCopies(telegramBotId: string): Promise<void> {
    for (const [key, token] of this.tokens) if (token.telegramBotId === telegramBotId) this.tokens.delete(key)
    return Promise.resolve()
  }

  recordOf(botId: string, destinationId: string): Promise<string | null> {
    return Promise.resolve(this.tokens.get(MemoryTokens.key(botId, destinationId))?.record ?? null)
  }

  ofOtherKeys(keyId: string, limit: number): Promise<StoredToken[]> {
    return Promise.resolve([...this.tokens.values()].filter((token) => token.keyId !== keyId).slice(0, limit))
  }

  replaceRecord(token: StoredToken, previous: string): Promise<void> {
    const key = MemoryTokens.key(token.botId, token.destinationId)
    if (this.tokens.get(key)?.record === previous) this.tokens.set(key, token)
    return Promise.resolve()
  }
}
