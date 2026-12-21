import type { Database } from '../../database/index.js'
import type { ChatRepository } from '../application/chat-repository.js'
import { PrismaChatRepository } from './prisma-chat-repository.js'

/** The joined chats on the store, for the modules that send to them. */
export const createChatRepository = (database: Database): ChatRepository => new PrismaChatRepository(database)
