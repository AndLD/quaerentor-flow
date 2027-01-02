import {
  API_KEY_PROVIDER,
  type BotConfiguration,
  firstTemplateOf,
  newChannelTemplate,
  TEST_POST_DESTINATION
} from '@quaerentor/contracts'
import {
  type Clock,
  type Logger,
  describeError,
  OWN_FAULT,
  type OwnFault,
  PassingFailure,
  publishes,
  sendsPost,
  RUN_STATE,
  RUN_TRIGGER,
  SKIP_REASON,
  type RunState,
  type RunTrigger,
  NO_READERS,
  type ReaderFeed,
  secretCleaner,
  ServiceKeysExhausted,
  STAGE,
  type TimeWindow
} from '@quaerentor/kernel'
import type { Bots } from '../../bots/index.js'
import {
  destinationsOfRun,
  readersOfRun,
  type RunTarget,
  type Runs,
  stageFailureOf,
  type StoredRun,
  testWritingLaterWait,
  type TopicGate,
  writingLaterWait
} from '../../runs/index.js'
import type { RunKeys } from '../../service-keys/index.js'
import { composeDigest, type Digest } from '../domain/digest.js'
import { LANGUAGE_PACKS } from '../domain/language-pack.js'
import { takeItem } from '../domain/item.js'
import type { PostTemplate } from '../domain/post-template.js'
import type { SelectedCandidate } from '../domain/selected-candidate.js'
import { withFixedItemSubjects } from '../domain/search-criteria.js'
import { FixedItemKind, linkedByFixedItem } from '../domain/fixed-item.js'
import { FillFixedItems } from './fixed-items/fill-fixed-items.js'
import type { FixedItemRecords } from './fixed-items/fixed-item-records.js'
import { fixedItemsOf } from './fixed-items/fixed-items-of.js'
import { DeduplicateEvents } from './deduplication/deduplicate-events.js'
import { DropKnownLinks } from './deduplication/drop-known-links.js'
import { CandidateFates } from './candidate-fates.js'
import type { FixedItemSources } from './fixed-item-sources.js'
import { LanguageModelContentBlocked } from './language-model-content-blocked.js'
import { LanguageModelFailed } from './language-model-failed.js'
import type { LanguageModel } from './language-model.js'
import { LanguageModelUnavailable } from './language-model-unavailable.js'
import type { LanguageModels } from './language-models.js'
import type { ItemStore } from './item-store.js'
import { SelectItems } from './selection/select-items.js'
import { WriteGeneratedText } from './writing/write-generated-text.js'
import { composeDestinationPost } from './writing/destination-posts.js'
import { WritingFailed } from './writing-failed.js'
import type { WrittenPostRepository } from './written-post.js'

/**
 * The destinations a run writes for: those that are live (task 21.14), or a channel test's own. A test run writes one post: for the bot's first channel, or, where it has none, by the first template that a copy of a public bot keeps (I-193) or, where there is none, the one that a
 * new channel of its language gets (record 0013).
 */
function destinationsOf(
  configuration: BotConfiguration,
  run: RunTarget,
  readers: boolean
): readonly Pick<BotConfiguration['destinations'][number], 'id' | 'template'>[] {
  if (run.trigger !== RUN_TRIGGER.Test) return destinationsOfRun(configuration, run, readers)
  const { destinations, language } = configuration
  return destinations.length > 0
    ? destinations.slice(0, 1)
    : [{ id: TEST_POST_DESTINATION, template: firstTemplateOf(configuration) ?? newChannelTemplate(language) }]
}

/**
 * The state the writing ends a run in, when it ends it: a preview and a test run show their posts, and a run that publishes for good waits
 * for its user when the bot it took asks for a review before publishing (task 24.1); any other run goes on to the publishing.
 */
function endOfWriting(
  run: Pick<StoredRun, 'trigger'>,
  configuration: BotConfiguration,
  preview: boolean
): RunState | undefined {
  if (preview) return RUN_STATE.Previewed
  return publishes(run.trigger) && configuration.reviewBeforePublishing ? RUN_STATE.AwaitingReview : undefined
}

/** The token of `WritingStage` among the providers. */
export const WRITING_STAGE = Symbol('WritingStage')

/** The texts of the footer's line that a new one must not repeat (0.1.0's number). */
const EARLIER_TEXTS = 30

/**
 * The second stage of a run (0.1.0's work of the model): the bot's fixed items filled (11.10), the run's candidates without the links the
 * bot took before, the selection by the
 * bot's description, topics and excluding groups, the grouping by event against the bot's recent stories, the stories kept, and for each
 * destination the post written by its template, checked for its language and rendered, kept for the publishing stage. No story ends the run
 * `rejected`. A model that is unavailable is a passing failure, which the queue's backoff tries again (0.1.0's later tries), except for what
 * it writes of a post, which then goes out without it; a model that gives no usable answer, or a missing key, fails the run at this stage. A preview ends here as `previewed`: its posts are kept to be shown,
 * and it keeps no story, so that the next run may still publish its items.
 */
export class WritingStage {
  constructor(
    private readonly runs: Runs,
    private readonly bots: Bots,
    private readonly keys: Pick<RunKeys, 'open'>,
    private readonly models: LanguageModels,
    private readonly items: ItemStore,
    private readonly posts: WrittenPostRepository,
    private readonly fixedSources: FixedItemSources,
    private readonly fixedRecords: FixedItemRecords,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly log: Logger,
    private readonly topics: Pick<TopicGate, 'refusedByProvider'>,
    /** The readers of a bot: the post of a digest whose owner's own chat is off is still written for them (task 27.2). */
    private readonly readers: ReaderFeed = NO_READERS
  ) {}

  /** `attempt` is the try of the run's writing, the first 1: a passing failure is tried again later inside the run's slot. */
  async handle(runId: string, attempt: number): Promise<void> {
    const run = await this.runs.begin(runId, STAGE.Writing)
    if (run === null) return
    let key: string | null = null
    let named: (reason: string) => string = (reason) => reason
    let faultOfKey: () => OwnFault | undefined = () => undefined
    let configuration: BotConfiguration | null = null
    try {
      configuration = await this.bots.configurationToRun(run.botId, run.botVersion, run.createdAt)
      if (configuration === null || run.timeWindow === undefined)
        throw new WritingFailed('the run has no configuration or window')
      const opened = await this.keys.open(run, API_KEY_PROVIDER.Gemini)
      if (opened === null) {
        if (run.trigger === RUN_TRIGGER.Test) throw new ServiceKeysExhausted(API_KEY_PROVIDER.Gemini)
        throw new WritingFailed("the bot's user has no key of Gemini", OWN_FAULT.NoKey)
      }
      key = opened.key
      named = opened.named ?? named
      faultOfKey = opened.fault ?? faultOfKey
      const model = this.models.modelOf(opened.key, opened.found, opened.fetch)
      // A preview and a test run keep their posts to be shown, and take no item
      const preview = !sendsPost(run.trigger)
      const digest = await this.takeStories(
        model,
        { botId: run.botId, userId: run.userId, runId, trigger: run.trigger, ...(run.wider && { web: true }) },
        configuration,
        run.timeWindow
      )
      if (digest === undefined) {
        await this.runs.complete(runId, STAGE.Writing, RUN_STATE.Rejected)
        return
      }
      const footerFallbacks: { destinationId: string; reason: string }[] = []
      const readers = await readersOfRun(this.readers, configuration, run)
      for (const destination of destinationsOf(configuration, run, readers)) {
        const reason = await this.write(model, { runId, botId: run.botId, destinationId: destination.id }, digest, {
          template: destination.template,
          window: run.timeWindow,
          configuration,
          preview
        })
        if (reason !== undefined)
          footerFallbacks.push({ destinationId: destination.id, reason: secretCleaner([opened.key])(reason) })
      }
      if (footerFallbacks.length > 0) await this.runs.mark(run, STAGE.Writing, { footerFallbacks })
      const ending = endOfWriting(run, configuration, preview)
      // A post held for review waits by the rules of the configuration the run took (task 24.4)
      await this.runs.complete(
        runId,
        STAGE.Writing,
        ending,
        undefined,
        ending === RUN_STATE.AwaitingReview ? configuration.reviewRules : undefined
      )
    } catch (error) {
      // What the model's provider refuses of a test run is refused as a topic is, and not a failure (record 0013)
      if (run.trigger === RUN_TRIGGER.Test && error instanceof LanguageModelContentBlocked && configuration !== null) {
        await this.topics.refusedByProvider(run, configuration)
        await this.runs.skip(run, STAGE.Writing, SKIP_REASON.ProviderBlocked)
        return
      }
      const clean = secretCleaner(key === null ? [] : [key])
      const passing =
        error instanceof LanguageModelUnavailable ||
        !(
          error instanceof WritingFailed ||
          error instanceof LanguageModelFailed ||
          error instanceof ServiceKeysExhausted
        )
      const made = attempt - 1
      if (passing) {
        const waitMs = await this.waitBeforeLaterTry(run, made)
        if (waitMs !== undefined) {
          // A test run's user waits at its page, which says why nothing moves
          if (run.trigger === RUN_TRIGGER.Test && error instanceof LanguageModelUnavailable) {
            await this.runs.mark(run, STAGE.Writing, { busy: true })
          }
          throw new PassingFailure(clean(keyNamed(error, named, describeError(error))), waitMs)
        }
      }
      const reason = clean(error instanceof WritingFailed ? error.reason : keyNamed(error, named, describeError(error)))
      const later = made > 0 ? `, later tries made: ${String(made)}` : ''
      // What the user's own key or setup failed is no incident: the user is told of it, as before
      const own =
        error instanceof WritingFailed ? error.fault : error instanceof LanguageModelFailed ? faultOfKey() : undefined
      await this.runs.fail(runId, STAGE.Writing, `${reason}${later}`, undefined, stageFailureOf(error, own))
    }
  }

  private async waitBeforeLaterTry(run: StoredRun, made: number): Promise<number | undefined> {
    if (run.trigger === RUN_TRIGGER.Test) return testWritingLaterWait(made)
    // A schedule that cannot be read does not stop the try: the store that fails it will fail the run's end too
    const nextRun = await this.bots.nextScheduledRunAfter(run.userId, run.botId, run.createdAt).catch(() => null)
    return writingLaterWait(made, this.clock.now(), nextRun)
  }

  /** The stories the run takes, kept, and the digest of the bot's topics they make; none when the run takes no story. */
  private async takeStories(
    model: LanguageModel,
    {
      botId,
      userId,
      runId,
      trigger,
      web
    }: {
      readonly botId: string
      readonly userId: string
      readonly runId: string
      readonly trigger: RunTrigger
      readonly web?: boolean
    },
    configuration: BotConfiguration,
    window: TimeWindow
  ): Promise<Digest | undefined> {
    const items = fixedItemsOf(configuration)
    const searches = items.filter((item) => item.kind === FixedItemKind.Search).length
    const fixed = await new FillFixedItems(
      this.fixedSources.requests,
      this.fixedSources.secrets,
      model,
      this.fixedRecords,
      this.log
    ).fill(items, {
      runId,
      botId,
      at: this.clock.now(),
      timeZone: configuration.timeZone,
      language: LANGUAGE_PACKS[configuration.language],
      search: () => this.fixedSources.searchOf({ userId, botId, trigger, web }, configuration.sources, searches)
    })
    const stored = this.items.forRun(botId, runId)
    const candidates = (await this.runs.candidatesOf(runId)).map(
      ({ title, link, source, summary, publishedAt, foundBy }) => ({
        title,
        link,
        source,
        summary,
        publishedAt,
        foundBy
      })
    )
    const { description, include, exclude } = configuration
    const criteria = withFixedItemSubjects({ scope: description, include, exclude }, fixed.filled)
    const fates = new CandidateFates(candidates)
    let stories: SelectedCandidate[]
    try {
      const isLinked = linkedByFixedItem(fixed.filled)
      const unknown = (await new DropKnownLinks(stored).drop(candidates)).filter(({ link }) => !isLinked(link))
      fates.linksMatched(unknown)
      const selection = await new SelectItems(model, this.log).select(unknown, criteria)
      fates.selected(selection)
      stories = await new DeduplicateEvents(model, stored, this.log).deduplicate(selection.kept, window)
      fates.deduplicated(selection.kept, stories)
    } finally {
      await this.record(runId, fates)
    }
    const taken = stories.map((story) =>
      takeItem({
        id: this.newId(),
        runId,
        ...story.candidate,
        placement: story.placement,
        importance: story.importance
      })
    )
    if (publishes(trigger)) await stored.addRun(taken)
    return composeDigest(taken, configuration.topics, configuration.itemLimit, fixed.filled)
  }

  /** Records what became of the run's candidates, also when the stage fails; the records only tell, so a failure of theirs fails nothing. */
  private async record(runId: string, fates: CandidateFates): Promise<void> {
    try {
      await this.runs.judgeCandidates(runId, fates.records())
    } catch (error) {
      this.log.warn({ runId, err: error }, 'the fates of the candidates could not be recorded')
    }
  }

  /** The post of one destination, composed and kept. */
  private async write(
    model: LanguageModel,
    at: { readonly runId: string; readonly botId: string; readonly destinationId: string },
    digest: Digest,
    {
      template,
      window,
      configuration,
      preview
    }: { template: PostTemplate; window: TimeWindow; configuration: BotConfiguration; preview: boolean }
  ): Promise<string | undefined> {
    const now = this.clock.now()
    const earlier = {
      lastGeneratedTexts: (count: number) =>
        this.posts.lastGeneratedTexts(at.botId, at.destinationId, Math.min(count, EARLIER_TEXTS))
    }
    const post = await composeDestinationPost(
      model,
      this.log,
      digest,
      { ...at, template, window, configuration, at: now },
      async () => {
        const generated = await new WriteGeneratedText(model, earlier).write(template, now, {
          timeZone: configuration.timeZone,
          language: configuration.language
        })
        return generated ?? {}
      }
    )
    if ('rejected' in post) {
      await this.runs.rejected(at.runId, at.destinationId)
      return undefined
    }
    const { generatedText, footerFallback, ...rendered } = post
    await this.posts.save({
      ...at,
      ...rendered,
      // A preview's footer text was not published, so the next posts may still say it
      ...(!preview && generatedText !== undefined && { generatedText }),
      createdAt: now
    })
    return footerFallback
  }
}

/** A failure of the model's provider says whose key it was, when it was a bot's own (I-188); any other error says what it says. */
function keyNamed(error: unknown, named: (reason: string) => string, reason: string): string {
  return error instanceof LanguageModelFailed ? named(reason) : reason
}
