import { BOT_FAILURE, type BotFailure, type StoredDraft } from '../../src/bots/index.js'
import type { BotDraftRepository } from '../../src/bots/application/bot-draft-repository.js'
import type { BotConfiguration } from '@quaerentor/contracts'
import type { MemoryBots } from './memory-bots.js'

/** The store of the drafts in memory, with the rules of the repository's port; it shares the bots of `MemoryBots`. */
export class MemoryBotDrafts implements BotDraftRepository {
  readonly drafts = new Map<string, StoredDraft>()

  constructor(private readonly bots: MemoryBots) {
    bots.dropDraft = (botId, revision) => {
      if (this.drafts.get(botId)?.revision !== revision) return false
      this.drafts.delete(botId)
      return true
    }
  }

  find(userId: string, botId: string): Promise<StoredDraft | null> {
    const bot = this.bots.bots.get(botId)
    return Promise.resolve(bot && bot.userId === userId && !bot.deleted ? (this.drafts.get(botId) ?? null) : null)
  }

  create(
    userId: string,
    botId: string,
    change: { version: number; configuration: BotConfiguration; at: Date }
  ): Promise<StoredDraft | BotFailure> {
    const bot = this.bots.bots.get(botId)
    if (!bot || bot.userId !== userId || bot.deleted) return Promise.resolve(BOT_FAILURE.NotFound)
    if (bot.version !== change.version) return Promise.resolve(BOT_FAILURE.StaleVersion)
    if (this.drafts.has(botId)) return Promise.resolve(BOT_FAILURE.DraftStale)
    const draft: StoredDraft = {
      botId,
      baseVersion: change.version,
      revision: 1,
      configuration: change.configuration,
      createdAt: change.at,
      updatedAt: change.at
    }
    this.drafts.set(botId, draft)
    return Promise.resolve(draft)
  }

  async replace(
    userId: string,
    botId: string,
    change: { revision: number; configuration: BotConfiguration; at: Date }
  ): Promise<StoredDraft | BotFailure> {
    if ((await this.find(userId, botId)) === null && !this.drafts.has(botId)) return BOT_FAILURE.NotFound
    const draft = this.drafts.get(botId)
    if (draft?.revision !== change.revision) return BOT_FAILURE.DraftStale
    const saved = { ...draft, revision: draft.revision + 1, configuration: change.configuration, updatedAt: change.at }
    this.drafts.set(botId, saved)
    return saved
  }

  async discard(userId: string, botId: string): Promise<boolean> {
    return (await this.find(userId, botId)) !== null && this.drafts.delete(botId)
  }
}
