import {
  API_KEY_PROVIDER,
  type IdeaAllowance,
  type TestMode,
  type TestPostStatus,
  type TopicRefusal
} from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { readBotKeys, readKeyList } from '@/lib/keys/read-keys'
import { createServerApi } from '@/lib/api/server-client'

/** What the visitor may do in the test mode now. */
export async function readTestMode(): Promise<TestMode> {
  const api = await createServerApi()
  return answerOf(await api.GET('/test-mode'), 'the test mode')
}

/** The refusal of the bot's topics as they are now, or nothing where they are served or not judged yet. */
export async function readTestRefusal(botId: string): Promise<TopicRefusal | undefined> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/test-refusal', { params: { path: { botId } } })
  return (await answerOf(answer, 'a refusal of topics')).refusal
}

/** Whether the post of a test run was sent to the private chat, or nothing for a run that is no test run of the visitor's. */
export async function readTestPost(botId: string, runId: string): Promise<TestPostStatus | null> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/runs/{runId}/test-post', { params: { path: { botId, runId } } })
  if (answer.response.status === 404) return null
  return answerOf(answer, 'a test post')
}

/** Whether the visitor saved a key of Gemini of their own, or the bot has one of its own when a bot is given (I-188). */
export async function hasOwnGeminiKey(botId?: string): Promise<boolean> {
  const { keys, serviceKeys } = await readKeyList()
  // The bots of a user an admin put on the service's keys work with no key of theirs, and are told of none missing (task 13.21)
  if (serviceKeys) return true
  const own = botId === undefined ? [] : await readBotKeys(botId)
  return [...keys, ...own].some(({ provider }) => provider === API_KEY_PROVIDER.Gemini)
}

/** What the signed-in user has left of the bots from a sentence, read on the server for the page (I-237). */
export async function readIdeaAllowance(): Promise<IdeaAllowance> {
  const api = await createServerApi()
  return answerOf(await api.GET('/bot-ideas/allowance'), 'the suggestions left')
}
