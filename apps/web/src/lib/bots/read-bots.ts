import type { ApiKeyProvider, Bot, BotList, Run } from '@quaerentor/contracts'
import { createServerApi } from '@/lib/api/server-client'

/** The signed-in visitor's bots, asked of the API on the server; an API that does not answer throws, for the error page. */
export async function readBots(): Promise<BotList['bots']> {
  const api = await createServerApi()
  const { data, response } = await api.GET('/bots')
  if (data === undefined) throw new Error(`The API answered ${String(response.status)} to the question of the bots`)
  return data.bots
}

/** A bot of the visitor for one of its editors, or nothing when the visitor has no such bot. */
export async function readBotSetup(botId: string): Promise<Bot | null> {
  const api = await createServerApi()
  const { data, response } = await api.GET('/bots/{botId}', { params: { path: { botId } } })
  if (response.status === 404) return null
  if (data === undefined) throw new Error(`The API answered ${String(response.status)} to the question of a bot`)
  return data
}

/** Whether the visitor keeps a key of a provider, which the sources and the models of their bots use. */
export async function hasKeyOf(provider: ApiKeyProvider): Promise<boolean> {
  const api = await createServerApi()
  const { data, response } = await api.GET('/account/keys')
  if (data === undefined) throw new Error(`The API answered ${String(response.status)} to the question of the keys`)
  return data.keys.some((key) => key.provider === provider)
}

/** A bot of the visitor and its newest run, or nothing when the visitor has no such bot (or it is another user's). */
export async function readBot(botId: string): Promise<{ bot: Bot; lastRun: Run | null } | null> {
  const api = await createServerApi()
  const params = { path: { botId } }
  const [bot, runs] = await Promise.all([
    api.GET('/bots/{botId}', { params }),
    api.GET('/bots/{botId}/runs', { params })
  ])
  if (bot.response.status === 404) return null
  if (bot.data === undefined || runs.data === undefined) {
    throw new Error(
      `The API answered ${String(bot.data === undefined ? bot.response.status : runs.response.status)} to the question of a bot`
    )
  }
  return { bot: bot.data, lastRun: runs.data.runs[0] ?? null }
}
