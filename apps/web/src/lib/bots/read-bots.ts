import type { ApiKeyProvider, Bot, BotList, Run, RequestSecretStatus } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** The signed-in visitor's bots, asked of the API on the server; an API that does not answer throws, for the error page. */
export async function readBots(): Promise<BotList['bots']> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/bots'), 'the bots')).bots
}

/** A bot of the visitor for one of its editors, or nothing when the visitor has no such bot. */
export async function readBotSetup(botId: string): Promise<Bot | null> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}', { params: { path: { botId } } })
  if (answer.response.status === 404) return null
  return answerOf(answer, 'a bot')
}

/** The secret headers saved for a bot's data requests, their hints only. */
export async function readRequestSecrets(botId: string): Promise<RequestSecretStatus[]> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/request-secrets', { params: { path: { botId } } })
  return (await answerOf(answer, 'the secret headers')).secrets
}

/** Whether the visitor keeps a key of a provider, which the sources and the models of their bots use. */
export async function hasKeyOf(provider: ApiKeyProvider): Promise<boolean> {
  const api = await createServerApi()
  const { keys } = await answerOf(await api.GET('/account/keys'), 'the keys')
  return keys.some((key) => key.provider === provider)
}

/** A bot of the visitor with its newest runs, the first of them its newest run, or nothing when the visitor has no such bot (or it is another user's). */
export async function readBot(botId: string): Promise<{ bot: Bot; lastRun: Run | null; runs: Run[] } | null> {
  const api = await createServerApi()
  const params = { path: { botId } }
  const [bot, runs] = await Promise.all([
    api.GET('/bots/{botId}', { params }),
    api.GET('/bots/{botId}/runs', { params })
  ])
  if (bot.response.status === 404) return null
  const [botData, runsData] = [await answerOf(bot, 'a bot'), await answerOf(runs, 'the runs of a bot')]
  return { bot: botData, lastRun: runsData.runs[0] ?? null, runs: runsData.runs }
}
