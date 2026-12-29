import type { BotReaders, BotStanding } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'
import { isOwner } from '@/lib/bots/read-standing'

/**
 * The readers of a bot, for the page of its channels and the page of its post (task 27.4): asked only of the bot's owner, and the API answers an owner who
 * does not hold `readers.manage` as it answers a bot that is not there, so that nothing is known of readers to anyone else. None here means: show nothing.
 */
export async function readBotReaders(botId: string, standing: Pick<BotStanding, 'access'>): Promise<BotReaders | null> {
  if (!isOwner(standing)) return null
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/readers', { params: { path: { botId } } })
  if (answer.response.status === 404) return null
  return answerOf(answer, 'the readers of a bot')
}
