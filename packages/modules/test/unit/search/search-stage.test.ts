import { MemoryBotKeys } from '../../support/memory-bot-keys.js'
import { jest } from '@jest/globals'
import type { BotConfiguration } from '@quaerentor/contracts'
import { ONE_JOB_A_STAGE } from '../../support/stage-concurrency.js'
import { keysAre } from '../../support/key-check.js'
import { RUN_STATE, PassingFailure, STAGE, type RunState, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { ApiKeys, UserKeys } from '../../../src/accounts/index.js'
import { BotSchedules } from '../../../src/bots/application/bot-schedules.js'
import { Bots } from '../../../src/bots/index.js'
import { Runs } from '../../../src/runs/index.js'
import type { TopicGate } from '../../../src/runs/index.js'
import { createLogger } from '../../../src/logging/index.js'
import type { ItemSearcher } from '../../../src/search/application/item-searcher.js'
import { SearchFailed } from '../../../src/search/application/search-failed.js'
import { RunSources } from '../../../src/search/application/run-sources.js'
import { SearchStage } from '../../../src/search/application/search-stage.js'
import type { SourceSettings } from '../../../src/search/domain/source-settings.js'
import type { FoundItems } from '@quaerentor/kernel'
import { GoogleNewsSearcher } from '../../../src/search/infrastructure/google-news/google-news-searcher.js'
import { HttpSearchers } from '../../../src/search/infrastructure/http-searchers.js'
import { doorOf } from '../../support/search/test-door.js'
import { RssFeedsSearcher } from '../../../src/search/infrastructure/rss/rss-feeds-searcher.js'
import { TavilySearcher } from '../../../src/search/infrastructure/tavily/tavily-searcher.js'
import { SearchStageConsumer } from '../../../src/search/interfaces/search-stage.consumer.js'
import { FakeCipher } from '../../support/fake-cipher.js'
import { MemoryBots } from '../../support/memory-bots.js'
import { MemoryRuns, RecordingQueue } from '../../support/memory-runs.js'
import { MemoryKeys } from '../../support/memory-keys.js'
import { NO_OUTLETS, noActiveOutlets, stubFeedReader } from '../../support/search/no-outlets.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { BotSources } from '../../../src/search/application/bot-sources.js'
import { largeLimits } from '../../support/plans/no-limits.js'
import { RecordingNotifier } from '../../support/notifications/memory-notifications.js'
import { runKeysOf } from '../../support/run-keys.js'
import { OPEN_TOPIC_GATE } from '../../support/open-topic-gate.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const KEY = `tvly-${'k'.repeat(32)}`
const at = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => at }
const log = createLogger({ service: 'runner', level: 'silent' })

/** The owner's configuration with every source enabled. */
const everySource = {
  ...ownerConfiguration,
  sources: {
    ...ownerConfiguration.sources,
    sources: ownerConfiguration.sources.sources.map((source) => ({ ...source, enabled: true }))
  }
}
const QUERY = 'економіка України курс гривні НБУ'

const found = (title: string, link: string, publishedAt = new Date('2026-12-12T08:00:00Z')): FoundItems => ({
  title,
  link,
  source: new URL(link).hostname,
  summary: `About ${title}`,
  publishedAt
})

/** The searches of the tests: each source of a kind answers as its function says. */
class FakeSearchers {
  readonly keys: (string | null)[] = []
  /** The beginnings of the windows that were searched. */
  readonly windows: Date[] = []
  constructor(private readonly answer: (settings: SourceSettings, query: string) => Promise<FoundItems[]>) {}

  searcherOf(settings: SourceSettings, tavilyKey: string | null): ItemSearcher {
    this.keys.push(tavilyKey)
    return {
      search: (query, window) => {
        this.windows.push(window.from)
        return this.answer(settings, query)
      }
    }
  }
}

let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

/** A bot of Ann's with the owner's configuration, a run of it started, and the stage over memory. */
async function setUp(
  answer: (settings: SourceSettings, query: string) => Promise<FoundItems[]>,
  withKey = true,
  gate: TopicGate = OPEN_TOPIC_GATE,
  configuration: BotConfiguration = everySource
): Promise<{
  stage: SearchStage
  runs: MemoryRuns
  runId: string
  queue: RecordingQueue
  searchers: FakeSearchers
  notifier: RecordingNotifier
  bots: Bots
}> {
  const queue = new RecordingQueue()
  const bots = new Bots(new MemoryBots(), new BotSchedules(queue), clock, () => BOT_ID, largeLimits())
  await bots.create(ANN, { name: 'News', configuration })
  const runs = new MemoryRuns()
  const facade = new Runs(
    runs,
    bots,
    queue,
    clock,
    newId,
    { pauseAfterFailures: 3 },
    largeLimits({ runsPer24Hours: 5 }),
    new RecordingNotifier()
  )
  const started = await facade.runNow(ANN, BOT_ID)
  const store = new MemoryKeys()
  if (withKey)
    await new ApiKeys(store, new FakeCipher(), keysAre(), clock, new RecordingNotifier()).save(ANN.id, 'tavily', KEY)
  const searchers = new FakeSearchers(answer)
  const notifier = new RecordingNotifier()
  const stage = new SearchStage(
    facade,
    bots,
    new BotSources(
      runKeysOf(new UserKeys(store, new FakeCipher(), new RecordingNotifier(), new MemoryBotKeys())),
      searchers,
      NO_OUTLETS,
      log
    ),
    notifier,
    gate
  )
  return { stage, runs, runId: started.ok ? started.value.id : '', queue, searchers, notifier, bots }
}

const stateOf = (runs: MemoryRuns, runId: string): RunState | undefined => runs.runs.get(runId)?.state

describe('the search stage', () => {
  it("asks every enabled source each query of the bot, with its user's key, and records each candidate with its topic and finders", async () => {
    const { stage, runs, runId, queue, searchers } = await setUp((_settings, query) =>
      Promise.resolve(
        query === QUERY
          ? [found('Курс', 'https://www.example.com/rate?utm_source=x'), found('Курс', 'https://example.com/rate')]
          : []
      )
    )

    await stage.handle(runId, false)

    const recorded = runs.candidates.get(runId) ?? []
    expect(recorded).toEqual([
      expect.objectContaining({
        topicId: 'economy',
        query: QUERY,
        link: 'https://www.example.com/rate?utm_source=x',
        foundBy: ['tavily', 'google-news', 'rss'],
        fate: 'found'
      })
    ])
    expect(searchers.keys).toEqual([KEY, KEY, KEY])
    expect(stateOf(runs, runId)).toBe(RUN_STATE.Searching)
    expect(runs.runs.get(runId)?.stages.search.state).toBe('done')
    expect(queue.sent.map((job) => job.queue)).toEqual(['default.search', 'default.writing'])
    await stage.handle(runId, false)
    expect(queue.sent).toHaveLength(2)
  })

  /** Makes the started run a test run, as the test mode starts one. */
  const asTest = (runs: MemoryRuns, runId: string): void => {
    const run = runs.runs.get(runId)
    if (run !== undefined) runs.runs.set(runId, { ...run, trigger: 'test' })
  }

  it('looks three days back and then a week for a test run that finds too little, and keeps the window it found in', async () => {
    const { stage, runs, runId, searchers } = await setUp(() => Promise.resolve([]))
    asTest(runs, runId)
    const to = runs.runs.get(runId)?.timeWindow?.to as Date

    await stage.handle(runId, false)

    const HOUR = 60 * 60 * 1000
    const lookBacks = new Set(searchers.windows.map((from) => (to.getTime() - from.getTime()) / HOUR))
    expect([...lookBacks].slice(1)).toEqual([72, 168])
    expect(runs.runs.get(runId)?.timeWindow?.from).toEqual(new Date(to.getTime() - 168 * HOUR))
  })

  it('looks no further than its searches allow', async () => {
    const { stage, runs, runId, searchers } = await setUp(() =>
      Promise.resolve([found('Курс', 'https://example.com/rate')])
    )
    asTest(runs, runId)
    const affords = jest.spyOn(RunSources.prototype, 'affords').mockReturnValue(false)

    await stage.handle(runId, false)

    expect(new Set(searchers.windows.map(Number)).size).toBe(1)
    affords.mockRestore()
  })

  it('keeps what a source that could not search again had found in the shorter window', async () => {
    let asked = 0
    const { stage, runs, runId } = await setUp(() => {
      asked += 1

      // The first window, all three sources with each of the twelve queries, finds one item; the wider ones, the feeds alone, another
      const link = asked <= 36 ? 'https://example.com/first' : 'https://example.com/wider'
      return Promise.resolve([found('Курс', link)])
    })
    asTest(runs, runId)

    await stage.handle(runId, false)

    const links = new Set((runs.candidates.get(runId) ?? []).map(({ link }) => link))
    expect([...links].sort()).toEqual(['https://example.com/first', 'https://example.com/wider'])
  })

  it('looks no further once it found enough, and never for a run by hand', async () => {
    const enough = (): Promise<FoundItems[]> =>
      Promise.resolve([1, 2, 3].map((id) => found(`News ${String(id)}`, `https://example.com/${String(id)}`)))
    const test = await setUp(enough)
    asTest(test.runs, test.runId)
    await test.stage.handle(test.runId, false)
    expect(new Set(test.searchers.windows.map(Number)).size).toBe(1)

    const manual = await setUp(() => Promise.resolve([]))
    await manual.stage.handle(manual.runId, false)
    expect(new Set(manual.searchers.windows.map(Number)).size).toBe(1)
  })

  it('tells the user which source stopped working, and ends it for one that answers', async () => {
    const { stage, runId, notifier, runs } = await setUp((settings) =>
      settings.id === 'rss' ? Promise.reject(new SearchFailed('the feed is gone')) : Promise.resolve([])
    )

    await stage.handle(runId, false)

    expect(notifier.told).toEqual([
      {
        userId: ANN.id,
        kind: NOTIFICATION_KIND.SourceStopped,
        params: { botId: expect.any(String) as string, botName: expect.any(String) as string, source: 'rss' }
      }
    ])
    expect(notifier.settled.map((settled) => settled.split(':').at(-1))).toEqual(['tavily', 'google-news'])
    // Kept with the run for its page (I-112)
    expect(runs.runs.get(runId)?.stages.search.failedSources).toEqual([{ sourceId: 'rss', reason: 'the feed is gone' }])
  })

  it('leaves out one search of a source that failed it alone, records it for the run’s page, and tells nothing of a source that did not end (28.2)', async () => {
    let calls = 0
    const { stage, runs, runId, notifier, searchers } = await setUp((settings, query) => {
      if (settings.id !== 'google-news') return Promise.resolve([found(query, 'https://example.com/a')])
      calls += 1
      return calls === 2
        ? Promise.reject(new SearchFailed('Google News could not be read: news.google.com answered 429'))
        : Promise.resolve([found(`G${String(calls)}`, `https://example.com/g${String(calls)}`)])
    })

    await stage.handle(runId, false)

    const search = runs.runs.get(runId)?.stages.search
    expect(stateOf(runs, runId)).not.toBe('failed')
    expect(calls).toBeGreaterThan(2)
    expect(search?.failedSources).toBeUndefined()
    expect(search?.outside).toEqual([
      {
        sourceId: 'google-news',
        searches: calls,
        leftOut: 1,
        reason: 'Google News could not be read: news.google.com answered 429',
        refused: 0,
        triedAgain: 0,
        waitedMs: 0
      }
    ])
    // The source did not end: no alarm, and it is told as answering
    expect(notifier.told).toEqual([])
    expect(notifier.settled.map((settled) => settled.split(':').at(-1))).toContain('google-news')
    expect(searchers.keys.length).toBeGreaterThan(0)
  })

  it('ends a source for the run after three searches failed in a row, with its one alarm', async () => {
    const { stage, runs, runId, notifier } = await setUp((settings, query) =>
      settings.id === 'google-news'
        ? Promise.reject(new SearchFailed('Google News could not be read'))
        : Promise.resolve([found(query, 'https://example.com/a')])
    )

    await stage.handle(runId, false)

    const search = runs.runs.get(runId)?.stages.search
    expect(search?.failedSources).toEqual([{ sourceId: 'google-news', reason: 'Google News could not be read' }])
    expect(search?.outside?.[0]).toMatchObject({ sourceId: 'google-news', leftOut: 3 })
    expect(notifier.told).toHaveLength(1)
  })

  it('records how many links the option to leave out media from Russia kept out, beside a source that failed (I-94)', async () => {
    const leaving = { ...everySource, sources: { ...everySource.sources, leaveOutRussia: true } }
    const answer = (settings: SourceSettings): Promise<FoundItems[]> =>
      settings.id === 'rss'
        ? Promise.reject(new SearchFailed('the feed is gone'))
        : Promise.resolve([
            found('Одне', 'https://lenta.ru/1'),
            found('Друге', 'https://eadaily.com/2'),
            found('Третє', 'https://ukrinform.ua/3')
          ])
    const on = await setUp(answer, true, OPEN_TOPIC_GATE, leaving)
    const off = await setUp(answer)

    await on.stage.handle(on.runId, false)
    await off.stage.handle(off.runId, false)

    const search = on.runs.runs.get(on.runId)?.stages.search
    expect(search?.leftOutOfRussia).toBe(2)
    expect(search?.failedSources).toEqual([{ sourceId: 'rss', reason: 'the feed is gone' }])
    expect((on.runs.candidates.get(on.runId) ?? []).map(({ link }) => link)).toEqual(
      expect.not.arrayContaining(['https://lenta.ru/1', 'https://eadaily.com/2'])
    )
    // The same search with the option off keeps them, and records no count
    expect((off.runs.candidates.get(off.runId) ?? []).map(({ link }) => link)).toContain('https://lenta.ru/1')
    expect(off.runs.runs.get(off.runId)?.stages.search.leftOutOfRussia).toBeUndefined()
  })

  it('names a stopped source without the bot’s name when that cannot be read', async () => {
    const { stage, runId, notifier, bots } = await setUp((settings) =>
      settings.id === 'rss' ? Promise.reject(new SearchFailed('the feed is gone')) : Promise.resolve([])
    )
    jest.spyOn(bots, 'nameOf').mockRejectedValue(new Error('the store is down'))

    await stage.handle(runId, false)

    expect(notifier.told.map(({ params }) => Object.keys(params ?? {}))).toEqual([['botId', 'source']])
  })

  it('fails the run at the search when every source fails, naming each, and cleans the key from the reason', async () => {
    const { stage, runs, runId } = await setUp((settings) =>
      Promise.reject(new SearchFailed(`${settings.id} refused ${KEY}`))
    )

    await stage.handle(runId, false)

    const run = runs.runs.get(runId)
    expect(run?.state).toBe('failed')
    expect(run?.stages.search.error).toContain(
      'every enabled source failed: tavily: tavily refused [redacted]; google-news'
    )
    expect(run?.stages.search.error).not.toContain(KEY)
  })

  it("fails the run at once when the bot's user has no key of Tavily", async () => {
    const { stage, runs, runId } = await setUp(() => Promise.resolve([]), false)

    await stage.handle(runId, false)

    expect(runs.runs.get(runId)?.stages.search.error).toBe("the bot's user has no key of Tavily")
  })

  it('leaves another failure to the queue to try again, and fails the run at the last try', async () => {
    const { stage, runs, runId } = await setUp(() => Promise.resolve([]))
    const recordFails = (): Promise<void> => Promise.reject(new Error(`the store is down ${KEY}`))
    runs.replaceCandidates = recordFails

    await expect(stage.handle(runId, false)).rejects.toThrow(PassingFailure)
    await expect(stage.handle(runId, false)).rejects.toThrow('the store is down [redacted]')
    await stage.handle(runId, true)

    expect(runs.runs.get(runId)).toMatchObject({ state: 'failed', stages: { search: { attempts: 3 } } })
  })

  it('ends skipped, before any search, a run whose topics stop it (record 0013)', async () => {
    const { stage, runs, runId, searchers, queue } = await setUp(() => Promise.resolve([]), true, {
      ...OPEN_TOPIC_GATE,
      judge: () => Promise.resolve('topic')
    })
    asTest(runs, runId)

    await stage.handle(runId, false)

    expect(runs.runs.get(runId)).toMatchObject({ state: RUN_STATE.Skipped, skipReason: 'topic' })
    expect(searchers.windows).toEqual([])
    expect(queue.sent.map((job) => job.queue)).toEqual(['default.search'])
  })

  it('fails a run whose configuration is gone', async () => {
    const { stage, runs, runId } = await setUp(() => Promise.resolve([]))
    const run = runs.runs.get(runId)
    if (run) runs.runs.set(runId, { ...run, botVersion: 9 })

    await stage.handle(runId, false)

    expect(runs.runs.get(runId)?.stages.search.error).toBe('the run has no configuration or window')
  })

  it("takes its group's search jobs from the queue", async () => {
    const { stage, runs, runId, queue } = await setUp(() => Promise.resolve([]))
    await new SearchStageConsumer(queue, stage, 'default', ONE_JOB_A_STAGE).onApplicationBootstrap()

    await queue.runPending()

    expect(stateOf(runs, runId)).toBe(RUN_STATE.Searching)
    expect(runs.runs.get(runId)?.stages.search.state).toBe('done')
  })
})

describe('the searches of the sources of a bot', () => {
  it("are 0.1.0's adapters, Tavily's with the user's key", () => {
    const searchers = new HttpSearchers('https://api.tavily.com', stubFeedReader, doorOf(stubFeedReader), log)
    const [tavily, google, rss] = ownerConfiguration.sources.sources as SourceSettings[]

    expect(searchers.searcherOf(tavily as SourceSettings, KEY, noActiveOutlets)).toBeInstanceOf(TavilySearcher)
    expect(
      searchers.searcherOf(
        { ...(tavily as SourceSettings), language: undefined } as SourceSettings,
        null,
        noActiveOutlets
      )
    ).toBeInstanceOf(TavilySearcher)
    expect(searchers.searcherOf(google as SourceSettings, null, noActiveOutlets)).toBeInstanceOf(GoogleNewsSearcher)
    expect(searchers.searcherOf(rss as SourceSettings, null, noActiveOutlets)).toBeInstanceOf(RssFeedsSearcher)
    expect(STAGE.Search).toBe('search')
  })
})
