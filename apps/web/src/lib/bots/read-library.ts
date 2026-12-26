import type { AutomaticSources, BotSource, LibrarySource } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** What a bot of the visitor takes from the library, or nothing when the visitor has no such bot. */
export async function readBotSources(botId: string, inDraft = false): Promise<BotSource[] | null> {
  const api = await createServerApi()
  const params = { params: { path: { botId } } }
  const answer = await (inDraft
    ? api.GET('/bots/{botId}/draft/sources', params)
    : api.GET('/bots/{botId}/sources', params))
  if (answer.response.status === 404) return null
  return (await answerOf(answer, "a bot's sources")).sources
}

/** The sources of the library that the visitor may see. */
export async function readLibrary(): Promise<LibrarySource[]> {
  const api = await createServerApi()
  return (await answerOf(await api.GET('/library'), 'the library')).sources
}

/** The sites that the service added to a bot by itself, or lost with an erased run (I-202); none for a bot the visitor does not have. */
export async function readAutomaticSources(botId: string): Promise<AutomaticSources | null> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/sources/automatic', { params: { path: { botId } } })
  if (answer.response.status === 404) return null
  return answerOf(answer, "a bot's automatic sources")
}
