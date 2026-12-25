import type { PublicBot, PublicRun } from '@quaerentor/contracts'
import { cache } from 'react'
import { readWebEnvironment } from '@/environment'
import { createApiClient } from '@/lib/api/client'

/** A public bot with its runs as everyone reads them. */
export interface PublicBotPage {
  readonly bot: PublicBot
  readonly runs: readonly PublicRun[]
  /** Its author shows no history of runs (I-199). */
  readonly historyHidden: boolean
}

/**
 * The page of a public bot, asked of the API on the server at every request (never kept, so that a block of an admin works at once); nothing for a
 * bot that is not public, whoever asks. An API that does not answer throws, for the error page: a page that says a bot is not there would say
 * something false.
 */
export const readPublicBot = cache(async (botId: string): Promise<PublicBotPage | null> => {
  const api = createApiClient({ baseUrl: readWebEnvironment().API_URL, cache: 'no-store' })
  const params = { path: { botId } }
  const [bot, runs] = await Promise.all([
    api.GET('/bots-library/bots/{botId}', { params }),
    api.GET('/bots-library/bots/{botId}/runs', { params })
  ])
  if (bot.response.status === 404 || runs.response.status === 404) return null
  if (bot.data === undefined || runs.data === undefined) {
    throw new Error(
      `The API answered ${String(bot.response.status)} and ${String(runs.response.status)} to the page of a bot`
    )
  }
  return { bot: bot.data, runs: runs.data.runs, historyHidden: runs.data.hidden }
})
