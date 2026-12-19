// The composition root of the process (stack §2): it reads the configuration, builds the adapters and starts the jobs; it is the only file that
// knows every layer. The later tasks add the adapters, the use cases, the scheduled jobs and the admin bot here.
import { resolve } from 'node:path'

import { MongoClient } from 'mongodb'
import type { DestinationStream } from 'pino'

import { DeduplicateEvents } from './application/deduplication/deduplicate-events'
import { DropKnownLinks } from './application/deduplication/drop-known-links'
import { AdminAccess } from './application/admin/admin-access'
import { ClearRun } from './application/clearing/clear-run'
import { QueryStatistics } from './application/statistics/query-statistics'
import { DeleteExpiredPosts } from './application/post/delete-expired-posts'
import { DeletePost } from './application/post/delete-post'
import { CheckPostLanguage } from './application/language/check-post-language'
import { WriteGeneratedText } from './application/writing/write-generated-text'
import { WritePost } from './application/writing/write-post'
import { FillFixedItems } from './application/fixed-items/fill-fixed-items'
import { PublishRunPost } from './application/post/publish-run-post'
import { ResendPost } from './application/post/resend-post'
import { REST_LATER_WAITS_MS, SendPostRest } from './application/post/send-post-rest'
import { ScheduleSwitch } from './application/schedule/schedule-switch'
import { ScheduleTimes, type TimesInForce } from './application/schedule/schedule-times'
import { ActiveOutlets } from './application/outlets/active-outlets'
import { FindFeeds } from './application/outlets/find-feeds'
import { ManageFeeds } from './application/outlets/manage-feeds'
import { FindOutlets } from './application/outlets/find-outlets'
import { RecordFeedStates } from './application/outlets/record-feed-states'
import { MergeOutlets } from './application/outlets/merge-outlets'
import { OutletSwitch } from './application/outlets/outlet-switch'
import { RecordCandidates } from './application/search/record-candidates'
import { RunBreakdowns } from './application/search/run-breakdowns'
import { RunSearch } from './application/search/run-search'
import { ScheduledRunNotices } from './application/search/scheduled-run-notices'
import { MODEL_LATER_WAITS_MS } from './application/search/model-later-tries'
import { SearchRunner } from './application/search/search-runner'
import { SearchSources, type Source } from './application/search/search-sources'
import { SelectNews } from './application/selection/select-news'
import type { LanguageModel } from './application/ports/language-model'
import { SourceKind, type SourceSettings } from './domain/news-source'
import { RunTrigger } from './domain/run-trigger'
import { secretCleaner } from './domain/secrets'
import type { Config } from './infrastructure/config/config'
import { loadConfig } from './infrastructure/config/load-config'
import { GoogleNewsSearcher } from './infrastructure/google-news/google-news-searcher'
import { HomepageFeedFinder } from './infrastructure/rss/homepage-feed-finder'
import { RssFeedsSearcher } from './infrastructure/rss/rss-feeds-searcher'
import { waitUnlessAborted } from './infrastructure/http/retry-with-backoff'
import { HttpJsonApi } from './infrastructure/http/http-json-api'
import { createLogger, type Logger } from './infrastructure/logger/create-logger'
import { LogLevel } from './infrastructure/logger/log-level'
import { GeminiLanguageModel } from './infrastructure/gemini/gemini-language-model'
import {
  FALLBACK_REQUEST_TIMEOUT_MS,
  LanguageModelWithFallback
} from './infrastructure/gemini/language-model-with-fallback'
import { withoutIgnoredOptions } from './infrastructure/mongodb/connection-string'
import { MongoCandidateRepository } from './infrastructure/mongodb/mongo-candidate-repository'
import { MongoFeedStateRepository } from './infrastructure/mongodb/mongo-feed-state-repository'
import { MongoOutletRepository } from './infrastructure/mongodb/mongo-outlet-repository'
import { MongoNewsItemRepository } from './infrastructure/mongodb/mongo-news-item-repository'
import { MongoPostRepository } from './infrastructure/mongodb/mongo-post-repository'
import { MongoRunDataRepository } from './infrastructure/mongodb/mongo-run-data-repository'
import { MongoScheduleStateRepository } from './infrastructure/mongodb/mongo-schedule-state-repository'
import { MongoScheduleTimesRepository } from './infrastructure/mongodb/mongo-schedule-times-repository'
import { MongoSearchRunRepository } from './infrastructure/mongodb/mongo-search-run-repository'
import { MongoSourceSwitchRepository } from './infrastructure/mongodb/mongo-source-switch-repository'
import { MongoStatisticsReader } from './infrastructure/mongodb/mongo-statistics-reader'
import { loadOwnerFiles, readTextFrom } from './infrastructure/owner-files/load-owner-files'
import { RandomIdGenerator } from './infrastructure/random-id-generator'
import { SystemClock } from './infrastructure/system-clock'
import { TelegramAdminChatMembership } from './infrastructure/telegram/telegram-admin-chat-membership'
import { TelegramMessageDeleter } from './infrastructure/telegram/telegram-message-deleter'
import { TelegramPublisher } from './infrastructure/telegram/telegram-publisher'
import { TavilyNewsSearcher } from './infrastructure/tavily/tavily-news-searcher'
import { AdminChatOutletsNotice } from './interfaces/admin-bot/admin-chat-outlets-notice'
import { AdminChatRunNotice } from './interfaces/admin-bot/admin-chat-run-notice'
import { createAdminBot } from './interfaces/admin-bot/create-admin-bot'
import { FEED_SEARCH_PATTERN, JobSchedule } from './interfaces/scheduling/job-schedule'
import { RetentionSchedule } from './interfaces/scheduling/retention-schedule'
import { SearchSchedule } from './interfaces/scheduling/search-schedule'

/** The running process: `stop` ends what it started and may be called more than once. */
export interface Application {
  readonly logger: Logger
  stop(): Promise<void>
}

/** The part of the Node process the root uses, so a test can drive it. */
export interface HostProcess {
  readonly env: Readonly<Record<string, string | undefined>>
  exitCode?: number | string | null | undefined
  once(signal: NodeJS.Signals, listener: () => void): unknown
}

const STOP_SIGNALS: readonly NodeJS.Signals[] = ['SIGTERM', 'SIGINT']

// The relative paths of the owner-edited files are read from the package folder, from the sources and from dist/ alike
const PACKAGE_ROOT = resolve(__dirname, '..')

/**
 * Reads the configuration and the files the owner edits, connects the store and starts the process; throws a `ConfigError` when the
 * environment is invalid, an `OwnerFileError` when a file is, and the error of the MongoDB driver when the store cannot be reached or prepared.
 * `beforeStarted` gets the application just before `started` is logged, so what a caller waits for with that line is already in place (I-47).
 */
export async function startApplication(
  environment: Readonly<Record<string, string | undefined>>,
  destination?: DestinationStream,
  beforeStarted?: (application: Application) => void
): Promise<Application> {
  const config = loadConfig(environment)
  const ownerFiles = loadOwnerFiles(config.files, readTextFrom(PACKAGE_ROOT))
  // One cleaning for the log, the stored errors and the admin chat (I-25)
  const clean = secretCleaner([
    config.telegram.publisherToken,
    config.telegram.adminToken,
    config.gemini.apiKey,
    config.tavily.apiKey
  ])
  const logger = createLogger(config.logLevel, destination, clean)

  const client = await MongoClient.connect(withoutIgnoredOptions(config.mongodb.uri))
  const db = client.db()
  const items = new MongoNewsItemRepository(db)
  const runs = new MongoSearchRunRepository(db, clean)
  const posts = new MongoPostRepository(db, Math.random, clean)
  const statistics = new MongoStatisticsReader(db)
  const scheduleState = new MongoScheduleStateRepository(db)
  const candidates = new MongoCandidateRepository(db)
  const outletStore = new MongoOutletRepository(db)
  const feedStates = new MongoFeedStateRepository(db)
  try {
    await Promise.all([
      items.ensureIndexes(),
      candidates.ensureIndexes(),
      outletStore.ensureIndexes(),
      feedStates.ensureIndexes(),
      runs.ensureIndexes(),
      posts.ensureIndexes(),
      statistics.ensureIndexes(),
      scheduleState.ensureIndexes()
    ])
  } catch (error) {
    await client.close()
    throw error
  }

  const { apiKey, apiUrl, model: modelName, fallbackModel } = config.gemini
  const clock = new SystemClock()
  const geminiModel = (name: string, options: { requestTimeoutMs?: number; maxTries?: number } = {}): LanguageModel =>
    new GeminiLanguageModel({
      apiKey,
      apiUrl,
      model: name,
      ...options,
      onRefusedAnswer: (reason) => {
        logger.warn({ model: name, reason }, 'an answer of the language model was refused')
      },
      onRequestEnded: ({ tries, modelVersion, tokens }) => {
        logger.info({ model: name, modelVersion, tries, tokens }, 'a request to the language model ended')
      }
    })
  const model = new LanguageModelWithFallback(
    { name: modelName, model: geminiModel(modelName), onceModel: geminiModel(modelName, { maxTries: 1 }) },
    fallbackModel === undefined
      ? undefined
      : { name: fallbackModel, model: geminiModel(fallbackModel, { requestTimeoutMs: FALLBACK_REQUEST_TIMEOUT_MS }) },
    logger,
    clock
  )
  const { blocked, outlets: outletSettings } = ownerFiles.sources
  await new MergeOutlets({ outlets: outletStore, neverAdd: outletSettings.neverAdd, log: logger }).run()
  const activeOutlets = new ActiveOutlets(outletStore, blocked, logger)
  const recordFeeds = new RecordFeedStates(feedStates, clock, logger)
  const sources = new SearchSources({
    sources: ownerFiles.sources.sources.map((settings) =>
      sourceOf(settings, config, logger, activeOutlets, recordFeeds)
    ),
    blocked: ownerFiles.sources.blocked,
    switches: new MongoSourceSwitchRepository(db),
    log: logger
  })
  const feedFinder = new HomepageFeedFinder({ rules: ownerFiles.languageRules })
  const ownerFeeds = ownerFiles.sources.sources.flatMap((source) =>
    source.kind === SourceKind.Rss ? source.feeds : []
  )
  const findFeeds = new FindFeeds({
    outlets: outletStore,
    states: feedStates,
    finder: feedFinder,
    clock,
    blocked,
    fileFeeds: ownerFeeds,
    log: logger
  })
  // A run that waits to try the model again (I-35) or to send the rest of a post (I-33) stops waiting, and fails, when the bot stops
  const stopping = new AbortController()
  let nextRunAfter: (from: Date) => Date | undefined = () => undefined
  const fixedItems = new FillFixedItems({ items: ownerFiles.fixedItems, api: new HttpJsonApi(), model, log: logger })
  const runSearch = new RunSearch({
    sources,
    selectNews: new SelectNews(model, logger),
    dropKnownLinks: new DropKnownLinks(items),
    deduplicateEvents: new DeduplicateEvents(model, items, logger),
    items,
    runs,
    clock,
    ids: new RandomIdGenerator(),
    criteria: ownerFiles.criteria,
    lookBackHours: config.search.lookBackHours,
    fixedItems,
    modelLaterTries: {
      waitsMs: MODEL_LATER_WAITS_MS,
      sleep: (ms) => waitUnlessAborted(ms, stopping.signal),
      nextRunAfter: (from) => nextRunAfter(from)
    },
    log: logger,
    recordCandidates: new RecordCandidates({
      store: candidates,
      clock,
      log: logger,
      recording: config.candidates.recording,
      cleanupDays: config.candidates.cleanupEnabled ? config.candidates.cleanupDays : undefined
    }),
    findOutlets: new FindOutlets({
      candidates,
      outlets: outletStore,
      feeds: findFeeds,
      notice: new AdminChatOutletsNotice({
        token: config.telegram.adminToken,
        apiUrl: config.telegram.apiUrl,
        chatId: config.telegram.adminChatId
      }),
      clock,
      log: logger,
      settings: outletSettings,
      blocked
    })
  })
  const publisher = new TelegramPublisher({
    token: config.telegram.publisherToken,
    apiUrl: config.telegram.apiUrl,
    channels: config.telegram.channels,
    logger
  })
  // The rest of a post a channel got only part of goes out later in the run's work, or at once by /resend (I-33)
  const sendPostRest = new SendPostRest({
    posts,
    publisher,
    log: logger,
    laterWaitsMs: REST_LATER_WAITS_MS,
    sleep: (ms) => waitUnlessAborted(ms, stopping.signal)
  })
  const publishRunPost = new PublishRunPost({
    items,
    posts,
    runs,
    writePost: new WritePost(model, logger),
    writeGeneratedText: new WriteGeneratedText(model, posts),
    checkLanguage: new CheckPostLanguage(model, posts, clock, ownerFiles.languageRules, logger),
    publisher,
    clock,
    topics: ownerFiles.topics,
    template: ownerFiles.template,
    newsLimit: config.post.newsLimit
  })
  // The schedule and the admin bot's /run share the runner, so one run works at a time
  const resendPost = new ResendPost({
    posts,
    items,
    deliver: publishRunPost,
    clock,
    topics: ownerFiles.topics,
    sources,
    fixedItems,
    sendRest: sendPostRest
  })
  const scheduledRuns = new ScheduledRunNotices({
    runs,
    notice: new AdminChatRunNotice({
      token: config.telegram.adminToken,
      apiUrl: config.telegram.apiUrl,
      chatId: config.telegram.adminChatId,
      clean
    }),
    clock,
    log: logger
  })
  const deleter = new TelegramMessageDeleter({ token: config.telegram.publisherToken, apiUrl: config.telegram.apiUrl })
  const deletePost = new DeletePost({ posts, deleter, clock, log: logger })
  const clearRun = new ClearRun({
    runs,
    data: new MongoRunDataRepository(db),
    deleter,
    clock,
    log: logger,
    outletSettings,
    blocked
  })
  const runner = new SearchRunner({
    runSearch,
    publishRunPost,
    resendPost,
    clearRun,
    scheduledRuns,
    log: logger,
    sendPostRest
  })
  const scheduleSwitch = new ScheduleSwitch(scheduleState)
  const schedule = new SearchSchedule({
    times: config.search.schedule,
    log: logger,
    pause: scheduleSwitch,
    job: { start: () => runner.start(RunTrigger.Scheduled)?.then((result) => result.run) }
  })
  nextRunAfter = (from) => schedule.nextRunAfter(from)
  // The times an administrator stored take precedence over SEARCH_SCHEDULE; they are read before the schedule is armed
  const scheduleTimes = new ScheduleTimes({
    store: new MongoScheduleTimesRepository(db),
    defaults: config.search.schedule,
    schedule
  })
  let timesInForce: TimesInForce
  try {
    timesInForce = await scheduleTimes.load()
  } catch (error) {
    await client.close()
    throw error
  }
  schedule.start()
  // The deletions of posts go through the runner too, so that none meets the clearing of a run
  const deleteExpired = new DeleteExpiredPosts({ posts, deletePost, clock, retentionDays: config.retention.days })
  const retention = new RetentionSchedule({
    enabled: config.retention.enabled,
    log: logger,
    job: { run: () => runner.deletePosts(() => deleteExpired.run()) }
  })
  retention.start()
  const feedSearch = new JobSchedule({
    enabled: outletSettings.findFeeds,
    pattern: FEED_SEARCH_PATTERN,
    name: 'feed search',
    run: async () => {
      const pass = await findFeeds.due()
      return pass?.searched === 0 ? undefined : pass
    },
    log: logger
  })
  feedSearch.start()

  // The admin bot reads its updates by long polling (stack §1) and answers the members of the admin chat only
  const adminBot = createAdminBot({
    token: config.telegram.adminToken,
    apiUrl: config.telegram.apiUrl,
    access: new AdminAccess({
      membership: new TelegramAdminChatMembership({
        token: config.telegram.adminToken,
        apiUrl: config.telegram.apiUrl,
        chatId: config.telegram.adminChatId
      }),
      clock,
      log: logger
    }),
    statistics: new QueryStatistics({ reader: statistics, clock }),
    deletePost: { delete: (postId) => runner.deletePosts(() => deletePost.delete(postId)) },
    clearRun,
    scheduleSwitch,
    scheduleTimes,
    runner,
    breakdowns: new RunBreakdowns({ runs, candidates }),
    excludedGroups: ownerFiles.criteria.exclude.map(({ group }) => group),
    sources,
    outlets: new OutletSwitch(outletStore),
    feeds: new ManageFeeds({
      owner: ownerFeeds,
      outlets: outletStore,
      states: feedStates,
      reader: feedFinder,
      clock,
      refused: [...blocked, ...outletSettings.neverAdd]
    }),
    findFeeds,
    log: logger,
    clean
  })
  let stopped: Promise<void> | undefined
  const polling = adminBot
    .start({
      onStart: () => {
        logger.info('admin bot polling')
      }
    })
    .catch((error: unknown) => {
      if (!stopped) {
        logger.error({ err: error }, 'the admin bot stopped polling')
      }
    })

  const stop = async (): Promise<void> => {
    stopping.abort(new Error('the bot stopped while the run waited to try again'))
    await schedule.stop()
    await runner.idle()
    await retention.stop()
    await feedSearch.stop()
    await adminBot.stop().catch((error: unknown) => {
      logger.warn({ err: error }, 'the admin bot could not confirm its last update')
    })
    await polling
    await client.close()
    logger.info('stopped')
  }
  const application: Application = {
    logger,
    stop: (): Promise<void> => (stopped ??= stop())
  }
  beforeStarted?.(application)
  logger.info(
    {
      channels: config.telegram.channels.length,
      schedule: timesInForce.times,
      scheduleFrom: timesInForce.source,
      sources: ownerFiles.sources.sources.length,
      topics: ownerFiles.topics.length
    },
    'started'
  )
  return application
}

/** A source of the sources file with the search of its kind. */
function sourceOf(
  settings: SourceSettings,
  config: Config,
  logger: Logger,
  outlets: ActiveOutlets,
  states: RecordFeedStates
): Source {
  switch (settings.kind) {
    case SourceKind.Tavily: {
      const { domains, language } = settings
      return {
        settings,
        searcher: new TavilyNewsSearcher({
          apiKey: config.tavily.apiKey,
          apiUrl: config.tavily.apiUrl,
          domains,
          outlets,
          ...(language !== undefined && { language })
        })
      }
    }
    case SourceKind.Rss:
      return {
        settings,
        searcher: new RssFeedsSearcher({
          feeds: settings.feeds,
          outlets,
          onFeedRead: (feed, items) => void states.answered(feed.url, items),
          onFeedFailed: (feed, reason, error) => {
            logger.warn({ source: settings.id, feed: feed.domain, err: error, reason }, 'an outlet feed failed')
            void states.failed(feed.url, reason)
          }
        })
      }
    case SourceKind.GoogleNewsRss:
      return {
        settings,
        searcher: new GoogleNewsSearcher({
          url: settings.url,
          edition: settings.edition,
          requestSpacingMs: settings.requestSpacingMs
        })
      }
  }
}

/** Starts the process and stops it on SIGTERM or SIGINT; an invalid configuration is logged and ends the process with exit code 1. */
export async function run(host: HostProcess, destination?: DestinationStream): Promise<Application | undefined> {
  try {
    return await startApplication(host.env, destination, (application) => {
      stopOnSignals(host, application)
    })
  } catch (error) {
    createLogger(LogLevel.Info, destination).fatal({ err: error }, 'the process could not start')
    host.exitCode = 1
    return undefined
  }
}

// Set before `started` is logged: a signal that follows that line gets a clean stop, not the default end of the process (I-47)
function stopOnSignals(host: HostProcess, application: Application): void {
  for (const signal of STOP_SIGNALS) {
    host.once(signal, () => {
      application.logger.info({ signal }, 'stop signal received')
      void application.stop().then(() => {
        host.exitCode = 0
      })
    })
  }
}

if (require.main === module) {
  void run(process)
}
