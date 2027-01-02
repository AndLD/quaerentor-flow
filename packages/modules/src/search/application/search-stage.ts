import {
  NOTIFICATION_KIND,
  type Notifier,
  type OwnFault,
  PassingFailure,
  publishes,
  RUN_TRIGGER,
  secretCleaner,
  type CleanSecrets,
  STAGE,
  describeError
} from '@quaerentor/kernel'
import type { Bots } from '../../bots/index.js'
import {
  CANDIDATE_FATE,
  type CandidateRecord,
  type Runs,
  stageFailureOf,
  type StoredRun,
  TEST_ENOUGH_CANDIDATES,
  TEST_LOOK_BACK_HOURS,
  testWindow,
  type TimeWindow,
  type TopicGate
} from '../../runs/index.js'
import { searchQueriesOf } from '../domain/search-query.js'
import type { BotSources } from './bot-sources.js'
import type { RunSources } from './run-sources.js'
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
    private readonly botSources: BotSources,
    private readonly notifier: Notifier,
    private readonly topics: Pick<TopicGate, 'judge'>
  ) {}

  async handle(runId: string, lastTry: boolean): Promise<void> {
    const run = await this.runs.begin(runId, STAGE.Search)
    if (run === null) return
    let key: string | null = null
    let asked: RunSources | undefined
    let named: (reason: string, sourceId?: string) => string = (reason) => reason
    let faultOfKey: () => OwnFault | undefined = () => undefined
    try {
      const configuration = await this.bots.configurationToRun(run.botId, run.botVersion, run.createdAt)
      if (configuration === null || run.timeWindow === undefined)
        throw new SearchFailed('the run has no configuration or window')
      // Before anything is spent on a search (record 0013)
      const stop = await this.topics.judge(run, configuration)
      if (stop !== null) {
        await this.runs.skip(run, STAGE.Search, stop)
        return
      }
      const queries = searchQueriesOf(configuration.include)
      const {
        sources,
        key: tavilyKey,
        named: namedOf,
        fault
      } = await this.botSources.forRun(
        {
          userId: run.userId,
          botId: run.botId,
          trigger: run.trigger,
          ...(run.wider && { web: true, wider: configuration.language })
        },
        configuration.sources,
        queries.length
      )
      key = tavilyKey
      asked = sources
      named = namedOf
      faultOfKey = fault
      const found = await this.searchWindow(run, run.timeWindow, queries, sources)
      // A source that left searches out and answered none has failed, and a run with no source left fails here as it always did
      sources.settle()
      await this.runs.recordCandidates(runId, found)
      await this.recordFindings(run, sources, secretCleaner([tavilyKey ?? '']), named)
      await this.tellOfSources(run, sources)
      // The watch of what the bot's runs find fails nothing of the run: a store that fails here fails its next stage, which the queue tries again.
      // A delivery again of a search that ended already watches nothing again
      if (await this.runs.complete(runId, STAGE.Search)) await this.runs.watchFound(run).catch(() => undefined)
    } catch (error) {
      const clean = secretCleaner(key === null ? [] : [key])
      // A search that failed is the run's failure; anything else (the store, the network of the runner) is tried again by the queue
      if (!(error instanceof SearchFailed) && !lastTry) throw new PassingFailure(clean(describeError(error)))
      // Only a search that failed can be a key's failing; the store's own error is not
      const reason = error instanceof SearchFailed ? named(error.reason) : describeError(error)
      if (asked !== undefined) {
        await this.recordFindings(run, asked, clean, named)
        await this.tellOfSources(run, asked)
      }
      // A search that the user's own key or setup failed is no incident: the user is told of it, as before
      const own = error instanceof SearchFailed ? (error.fault ?? faultOfKey()) : undefined
      await this.runs.fail(runId, STAGE.Search, clean(reason), undefined, stageFailureOf(error, own))
    }
  }

  /**
   * The candidates of the run's window. A test run that finds too little looks three days back, then a week, before any request of the model
   * (record 0013), and keeps the window it found them in, which its post names.
   */
  private async searchWindow(
    run: StoredRun,
    window: TimeWindow,
    queries: ReturnType<typeof searchQueriesOf>,
    sources: RunSources
  ): Promise<CandidateRecord[]> {
    const ask = async (within: TimeWindow): Promise<CandidateRecord[]> => {
      const found: CandidateRecord[] = []
      for (const { placement, query, terms } of queries) {
        for (const candidate of await sources.search(query, within, terms)) {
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
      return found
    }
    let asked = window
    let found = await ask(asked)
    if (run.trigger !== RUN_TRIGGER.Test) return found
    for (const hours of TEST_LOOK_BACK_HOURS.slice(1)) {
      if (new Set(found.map(({ link }) => link)).size >= TEST_ENOUGH_CANDIDATES) break
      // No source may search again: the service's key is not spent past the bound
      if (!sources.affords(queries.length)) break
      asked = testWindow(window.to, hours)
      await this.runs.lookBack(run, asked.from)
      const wider = await ask(asked)
      // What a source that could not search again found stays
      const again = new Set(wider.map(({ query, link }) => `${query} ${link}`))
      found = [...wider, ...found.filter(({ query, link }) => !again.has(`${query} ${link}`))]
    }
    return found
  }

  /**
   * Keeps with the run, for its page, the sources that failed (a search that succeeds without them says nothing else of them), the searches that
   * were left out and what the door spent on them (28.2), and how many links the option to leave out the media of Russia kept out (I-94), so that an empty post is understood. One mark: a second would
   * write the stage's record over the first.
   */
  private async recordFindings(
    run: StoredRun,
    sources: RunSources,
    clean: CleanSecrets,
    named: (reason: string, sourceId?: string) => string
  ): Promise<void> {
    const failedSources = sources
      .failures()
      .map(({ sourceId, reason }) => ({ sourceId, reason: clean(named(reason, sourceId)) }))
    const leftOutOfRussia = sources.leftOutOfRussia()
    const outside = sources
      .work()
      .map(({ sourceId, reason, ...counts }) => ({ sourceId, reason: clean(named(reason, sourceId)), ...counts }))
    if (failedSources.length === 0 && leftOutOfRussia === 0 && outside.length === 0) return
    await this.runs.mark(run, STAGE.Search, {
      ...(failedSources.length > 0 && { failedSources }),
      ...(outside.length > 0 && { outside }),
      ...(leftOutOfRussia > 0 && { leftOutOfRussia })
    })
  }

  /** A source of the bot that stopped working is told once, until it answers again; a preview and a test run tell nothing. */
  private async tellOfSources(run: StoredRun, sources: RunSources): Promise<void> {
    if (!publishes(run.trigger)) return
    const { userId, botId } = run
    const nameOf = (sourceId: string): string => `source:${botId}:${sourceId}`
    for (const sourceId of sources.answered()) await this.notifier.settle(userId, nameOf(sourceId))
    const failed = sources.failures()
    if (failed.length === 0) return
    // A name that cannot be read leaves the notification without it
    const botName = await this.bots.nameOf(userId, botId).catch(() => undefined)
    for (const { sourceId } of failed) {
      await this.notifier.tellOngoing(userId, nameOf(sourceId), {
        kind: NOTIFICATION_KIND.SourceStopped,
        params: { botId, source: sourceId, ...(botName !== undefined && { botName }) }
      })
    }
  }
}
