import type { ApiKeyProvider, Bot, BotList, Run, RequestSecretStatus } from '@quaerentor/contracts'
import { redirect } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { answerOf } from '@/lib/api/answer-of'
import { readBotKeyList, readBotKeys, readKeyList } from '@/lib/keys/read-keys'
import { createServerApi } from '@/lib/api/server-client'
import { AREA_PATH } from '@/lib/session/areas'
import { isUnreadableBot, UNREADABLE_BOT } from './unreadable'

/** Takes the visitor to the page of the bot, which tells that its settings cannot be read, from an editor or a run that needs them. */
async function toUnreadableBot(botId: string): Promise<never> {
  return redirect(`/${await getLocale()}${AREA_PATH.Cabinet}/bots/${botId}`)
}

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
  if (isUnreadableBot(answer)) return toUnreadableBot(botId)
  return answerOf(answer, 'a bot')
}

/** The secret headers saved for a bot's data requests, their hints only. */
export async function readRequestSecrets(botId: string): Promise<RequestSecretStatus[]> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/request-secrets', { params: { path: { botId } } })
  return (await answerOf(answer, 'the secret headers')).secrets
}

/** Whether the visitor keeps a key of a provider, which the sources and the models of their bots use; with a bot, its own key counts too (I-188). */
export async function hasKeyOf(provider: ApiKeyProvider, botId?: string): Promise<boolean> {
  // For a bot, the answer is the bot's own: its keys, and the providers whose key its owner's account has, which is the owner's and not the reader's (task I-233)
  if (botId !== undefined) {
    const list = await readBotKeyList(botId)
    return (
      list.serviceKeys || list.accountProviders.includes(provider) || list.keys.some((key) => key.provider === provider)
    )
  }
  const { keys, serviceKeys } = await readKeyList()
  // A user on the service's keys is reminded of no key: the service's serve every provider
  if (serviceKeys) return true
  return keys.some((key) => key.provider === provider)
}

type ReadBot = { bot: Bot; lastRun: Run | null; runs: Run[] }

/** A bot of the visitor with its newest runs, the first of them its newest run, or nothing when the visitor has no such bot (or it is another user's). */
export async function readBot(botId: string): Promise<ReadBot | null> {
  const found = await readBotOrUnreadable(botId)
  return found === UNREADABLE_BOT ? toUnreadableBot(botId) : found
}

/** The same, or `UNREADABLE_BOT` for a bot whose stored settings this version cannot read: its own page tells so. */
export async function readBotOrUnreadable(botId: string): Promise<ReadBot | typeof UNREADABLE_BOT | null> {
  const api = await createServerApi()
  const params = { path: { botId } }
  const [bot, runs] = await Promise.all([
    api.GET('/bots/{botId}', { params }),
    api.GET('/bots/{botId}/runs', { params })
  ])
  if (bot.response.status === 404) return null
  if (isUnreadableBot(bot)) return UNREADABLE_BOT
  const [botData, runsData] = [await answerOf(bot, 'a bot'), await answerOf(runs, 'the runs of a bot')]
  return { bot: botData, lastRun: runsData.runs[0] ?? null, runs: runsData.runs }
}
