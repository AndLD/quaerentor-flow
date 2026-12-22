import type { Database } from '../../database/index.js'
import { createChatRepository } from '../../service-bot/index.js'
import type { TopicGate } from '../../runs/index.js'
import type { DigestOutlet } from '../application/digest-delivery.js'

/** The digest's way out: the service's Telegram bot, the users' joined chats, and what an admin closed. */
export function digestOutletOf(
  database: Database,
  token: string,
  topics: Pick<TopicGate, 'digestAllowed'>
): DigestOutlet {
  const chats = createChatRepository(database)
  return {
    token,
    topicsAllowed: (run, configuration) => topics.digestAllowed(run, configuration),
    chatOf: async (userId) => (await chats.chatOfUser(userId))?.chatId ?? null,
    left: async (chatId) => {
      await chats.leaveOfTelegram(chatId)
    },
    // What an admin closed of the test mode stops the service's bot for the user, the digest too
    isClosed: async (userId) => (await database.testClosure.count({ where: { userId } })) > 0
  }
}
