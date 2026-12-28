import type { BotGift, BotTelegramBots } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** What guests gave to a bot that stays with it, and who gave each (task I-233): read by the owner and a manager. */
export async function readBotGifts(botId: string): Promise<BotGift[]> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/bots/{botId}/gifts', { params: { path: { botId } } }), 'what guests gave'))
    .gifts
}

/** The owner's Telegram bots that the bot uses, for a manager to connect a channel with besides their own (task I-233). */
export async function readBotTelegramBots(botId: string): Promise<BotTelegramBots['bots']> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/telegram-bots', { params: { path: { botId } } })
  return (await answerOf(answer, 'the Telegram bots that the bot uses')).bots
}
