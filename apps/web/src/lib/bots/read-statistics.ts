import type { BotStatistics } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** What happened to the posts of a bot of the visitor, or nothing when the visitor has no such bot. */
export async function readBotStatistics(botId: string): Promise<BotStatistics | null> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/statistics', { params: { path: { botId } } })
  if (answer.response.status === 404) return null
  return answerOf(answer, 'the statistics of a bot')
}
