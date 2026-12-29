import { type BotConfiguration } from '@quaerentor/contracts'
import { NO_READERS, RUN_TRIGGER, type ReaderFeed } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import { createChatRepository } from '../../service-bot/index.js'
import { readersGetPost } from './run-destinations.js'

/** The token of `TestPostAudience` among the providers. */
export const TEST_POST_AUDIENCE = Symbol('TestPostAudience')

/**
 * How many readers a test post of a digest reaches (I-238), told before the press: a number and never who. It is the readers that the rule lets the
 * post go to now (`readersGetPost`, the owner's permission read as at the send), not the owner's own chat when that is a reader too, since that
 * chat is written once.
 */
export class TestPostAudience {
  constructor(
    private readonly feed: ReaderFeed = NO_READERS,
    private readonly chatOf: (userId: string) => Promise<string | null> = () => Promise.resolve(null)
  ) {}

  async readersOf(
    bot: { readonly id: string; readonly configuration: Pick<BotConfiguration, 'destinations'> },
    ownerId: string,
    destinationId: string
  ): Promise<number> {
    const target = { trigger: RUN_TRIGGER.ChannelTest, destinationId }
    if (!bot.configuration.destinations.some((destination) => readersGetPost(destination, target))) return 0
    const { readers } = await this.feed.audienceOf(bot.id, ownerId)
    if (readers.length === 0) return 0
    const own = await this.chatOf(ownerId)
    return readers.filter((reader) => reader !== own).length
  }
}

/** The reckoning over a store: the owner's own chat is the one that they joined to the service's bot. */
export const createTestPostAudience = (database: Database, feed: ReaderFeed): TestPostAudience =>
  new TestPostAudience(
    feed,
    async (userId) => (await createChatRepository(database).chatOfUser(userId))?.chatId ?? null
  )
