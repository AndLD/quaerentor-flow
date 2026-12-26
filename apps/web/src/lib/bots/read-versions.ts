import type { BotVersionDetail, BotVersionPage } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** A page of the versions of a bot of the visitor, the newest first, after the version that the page before it ended at; nothing when the visitor has no such bot. */
export async function readBotVersions(botId: string, after?: number): Promise<BotVersionPage | null> {
  const api = await createServerApi()
  const answer = await api.POST('/bots/{botId}/versions/search', {
    params: { path: { botId } },
    body: after === undefined ? {} : { after }
  })
  if (answer.response.status === 404) return null
  return answerOf(answer, 'the versions of a bot')
}

/** One version of a bot of the visitor with what it changed; nothing when the visitor has no such bot or version. */
export async function readBotVersion(botId: string, version: number): Promise<BotVersionDetail | null> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/versions/{version}', {
    params: { path: { botId, version: String(version) } }
  })
  if (answer.response.status === 404) return null
  return answerOf(answer, 'a version of a bot')
}
