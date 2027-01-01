import type { RunDetail, RunList } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'
import { runDetailOf } from './run-answer'

/** The newest runs of a bot of the visitor, or nothing when the visitor has no such bot. */
export async function readRuns(botId: string): Promise<RunList['runs'] | null> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/runs', { params: { path: { botId } } })
  if (answer.response.status === 404) return null
  return (await answerOf(answer, 'the runs of a bot')).runs
}

/** A run of a bot of the visitor with its breakdown and its posts, or nothing when the visitor has no such run. */
export async function readRun(botId: string, runId: string): Promise<RunDetail | null> {
  const api = await createServerApi()
  const answer = await api.GET('/bots/{botId}/runs/{runId}', { params: { path: { botId, runId } } })
  if (answer.response.status === 404) return null
  return runDetailOf(await answerOf(answer, 'a run'))
}
