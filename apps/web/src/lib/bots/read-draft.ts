import type { BotDraft } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** The draft of a bot's settings with the live ones, or nothing when the visitor has no such bot. */
export async function readBotDraft(botId: string): Promise<BotDraft | null> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/draft', { params: { path: { botId } } })
  if (answer.response.status === 404) return null
  return answerOf(answer, "a bot's draft")
}
