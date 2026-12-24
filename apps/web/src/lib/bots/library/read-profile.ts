import type { BotProfile } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** The public profile of a bot of the visitor, or nothing when the visitor has no such bot. */
export async function readBotProfile(botId: string): Promise<BotProfile | null> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/profile', { params: { path: { botId } } })
  if (answer.response.status === 404) return null
  return answerOf(answer, "a bot's public profile")
}

/** The tags that the public bots of other users use, which the settings of a bot suggest. */
export async function readTagSuggestions(): Promise<string[]> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/bots-library/tag-suggestions'), 'the tags of the bots library')).tags
}
