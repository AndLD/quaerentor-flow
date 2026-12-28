import type { ApiKeyList, ApiKeyStatus, BotApiKeyList, BotsWithOwnKeys } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** The keys the signed-in visitor keeps, and whether an admin put their bots on the service's keys (task 13.21), asked of the API on the server. */
export async function readKeyList(): Promise<ApiKeyList> {
  const api = await createServerApi()
  return answerOf(await api.GET('/account/keys'), 'the keys')
}

/** The keys the signed-in visitor keeps, by their hints and states. */
export async function readKeys(): Promise<ApiKeyStatus[]> {
  return (await readKeyList()).keys
}

/** Whether the visitor's bots work on the service's keys: their own stay saved and are not used, and no key is asked for. */
export async function readOnServiceKeys(): Promise<boolean> {
  return (await readKeyList()).serviceKeys
}

/** The bots of the signed-in visitor that have a key of their own, which the account's page says do not use its key (I-188). */
export async function readBotsWithOwnKeys(): Promise<BotsWithOwnKeys['bots']> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/account/keys/bots'), 'the bots with keys of their own')).bots
}

/** A bot's own keys by their hints and states, whether its owner's bots work on the service's keys, and the providers whose key the owner's account has (I-188, I-233). */
export async function readBotKeyList(botId: string): Promise<BotApiKeyList> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/keys', { params: { path: { botId } } })
  return answerOf(answer, "the bot's keys")
}

/** A bot's own keys, by their hints and states (I-188). */
export async function readBotKeys(botId: string): Promise<ApiKeyStatus[]> {
  return (await readBotKeyList(botId)).keys
}
