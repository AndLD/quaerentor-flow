import { type ReaderAudience, type ReaderFeed, READERS_HELD } from '@quaerentor/kernel'
import { READER_VERDICT, type ReaderRule } from './reader-rule.js'
import type { Readers } from './readers.js'

/**
 * The readers a bot's post may go to (27.2): the active readers of the bot, where its owner holds the permission and is on a key of their own;
 * otherwise none, with the reason. Asked at each sending, so that a permission taken or a switch to the service's keys holds from the next.
 */
export class ReaderAudiences implements ReaderFeed {
  constructor(
    private readonly readers: Pick<Readers, 'ofBot'>,
    private readonly rule: Pick<ReaderRule, 'verdictOf'>
  ) {}

  async audienceOf(botId: string, ownerId: string): Promise<ReaderAudience> {
    const readers = await this.readers.ofBot(botId)
    // No reader, nothing to hold back: the rule is asked only of a bot that has some
    if (readers.length === 0) return { readers: [] }
    const verdict = await this.rule.verdictOf(ownerId)
    if (verdict === READER_VERDICT.Allowed) return { readers: readers.map(({ telegramId }) => telegramId) }
    return {
      readers: [],
      held: verdict === READER_VERDICT.NoPermission ? READERS_HELD.NoPermission : READERS_HELD.ServiceKeys
    }
  }
}
