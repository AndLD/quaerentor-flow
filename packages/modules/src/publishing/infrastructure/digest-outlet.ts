import type { Database } from '../../database/index.js'
import { createChatRepository } from '../../service-bot/index.js'
import { testModeClosures } from '../../test-mode/index.js'
import type { DigestOutlet } from '../application/digest-delivery.js'

/** The digest's way out: the service's Telegram bot, the users' joined chats, and what an admin closed. */
export function digestOutletOf(database: Database, token: string): DigestOutlet {
  const chats = createChatRepository(database)
  const closures = testModeClosures(database)
  return {
    token,
    chatOf: async (userId) => (await chats.chatOfUser(userId))?.chatId ?? null,
    left: async (chatId) => {
      await chats.leaveOfTelegram(chatId)
    },
    isClosed: (userId) => closures.isClosed(userId)
  }
}
