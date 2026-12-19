import { PassingFailure, secretCleaner, STAGE } from '@quaerentor/kernel'
import type { Bots } from '../../bots/index.js'
import { CANDIDATE_FATE, type CandidateRecord, type Runs } from '../../runs/index.js'
import { searchQueriesOf } from '../domain/search-query.js'
import type { BotSources } from './bot-sources.js'
import { SearchFailed } from './search-failed.js'

/** The token of `SearchStage` among the providers. */
export const SEARCH_STAGE = Symbol('SearchStage')

/**
 * The first stage of a run (0.1.0's search): every enabled source of the bot asked each short query of each topic in the run's window, each
 * query's answers merged by link with the sources that found it, and every candidate recorded with the topic whose query found it. A failed
 * search fails the run at this stage with its reason, cleaned of the key; any other error is tried again by the queue, and fails the run at
 * the last try.
 */
export class SearchStage {
  constructor(
    private readonly runs: Runs,
    private readonly bots: Bots,
    private readonly botSources: BotSources
  ) {}

  async handle(runId: string, lastTry: boolean): Promise<void> {
    const run = await this.runs.begin(runId, STAGE.Search)
    if (run === null) return
    let key: string | null = null
    try {
      const configuration = await this.bots.configurationOf(run.botId, run.botVersion)
      if (configuration === null || run.timeWindow === undefined)
        throw new SearchFailed('the run has no configuration or window')
      const queries = searchQueriesOf(configuration.include)
      const { sources, key: tavilyKey } = await this.botSources.forRun(
        { userId: run.userId, botId: run.botId },
        configuration.sources,
        queries.length
      )
      key = tavilyKey
      const found: CandidateRecord[] = []
      for (const { placement, query, terms } of queries) {
        for (const candidate of await sources.search(query, run.timeWindow, terms)) {
          const { topicId, partId } = placement
          found.push({
            topicId,
            ...(partId !== undefined && { partId }),
            query,
            ...candidate,
            fate: CANDIDATE_FATE.Found
          })
        }
      }
      await this.runs.recordCandidates(runId, found)
      await this.runs.complete(runId, STAGE.Search)
    } catch (error) {
      const clean = secretCleaner(key === null ? [] : [key])
      // A search that failed is the run's failure; anything else (the store, the network of the runner) is tried again by the queue
      if (!(error instanceof SearchFailed) && !lastTry) throw new PassingFailure(clean(String(error)))
      const reason = error instanceof SearchFailed ? error.reason : String(error)
      await this.runs.fail(runId, STAGE.Search, clean(reason))
    }
  }
}
