import type { BotProfile, PublicBot, PublicRun } from '@quaerentor/contracts'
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

/** A bot of the visitor as everyone would read it in the bots library, and its last runs, also before it is published (task 25.5); nothing for a bot that is not the visitor's. */
export async function readBotPreview(
  botId: string
): Promise<{ bot: PublicBot; runs: PublicRun[]; historyHidden: boolean } | null> {
  const api = await createServerApi()
  const params = { params: { path: { botId } } }
  const [bot, runs] = await Promise.all([
    api.GET('/bots/{botId}/profile/preview', params),
    api.GET('/bots/{botId}/profile/preview/runs', params)
  ])
  if (bot.response.status === 404 || runs.response.status === 404) return null
  const history = await answerOf(runs, "a bot's last runs in the bots library")
  return {
    bot: await answerOf(bot, "a bot's preview in the bots library"),
    runs: history.runs,
    historyHidden: history.hidden
  }
}
