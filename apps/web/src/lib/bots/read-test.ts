import { API_KEY_PROVIDER, type TestMode, type TestPostStatus, type TopicRefusal } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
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

/** Whether the visitor saved a key of Gemini of their own. */
export async function hasOwnGeminiKey(): Promise<boolean> {
  const api = await createServerApi()
  const { keys } = await answerOf(await api.GET('/account/keys'), 'the keys')
  return keys.some(({ provider }) => provider === API_KEY_PROVIDER.Gemini)
}
