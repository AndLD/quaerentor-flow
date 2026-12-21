import { API_KEY_PROVIDER, type BotConfiguration } from '@quaerentor/contracts'
import {
  type Clock,
  type Logger,
  describeError,
  PassingFailure,
  RUN_STATE,
  RUN_TRIGGER,
  secretCleaner,
  STAGE,
  type TimeWindow
} from '@quaerentor/kernel'
import type { UserKeys } from '../../accounts/index.js'
import type { Bots } from '../../bots/index.js'
import { type Runs, type StoredRun, writingLaterWait } from '../../runs/index.js'
import { composeDigest, type Digest, withItems, withoutItems } from '../domain/digest.js'
import { LANGUAGE_PACKS, type LanguagePack } from '../domain/language-pack.js'
import { languageRulesOf } from '../domain/language-rules.js'
import { LanguageVerdict } from '../domain/language-verdict.js'
import { takeItem } from '../domain/item.js'
import type { PostTemplate } from '../domain/post-template.js'
import type { SelectedCandidate } from '../domain/selected-candidate.js'
import { type Highlight, type ItemWriting, NO_WRITING, type PostWriting } from '../domain/post-writing.js'
import { renderPost } from '../domain/render-post.js'
import { withFixedItemSubjects } from '../domain/search-criteria.js'
import { FixedItemKind } from '../domain/fixed-item.js'
import {
  FillFixedItems,
  type FixedItemHeaders,
  type FixedItemRequests,
  type FixedItemSearch
} from './fixed-items/fill-fixed-items.js'
import type { FixedItemRecords } from './fixed-items/fixed-item-records.js'
import { fixedItemsOf } from './fixed-items/fixed-items-of.js'
import { DeduplicateEvents } from './deduplication/deduplicate-events.js'
import { DropKnownLinks } from './deduplication/drop-known-links.js'
import { CheckPostLanguage, type LanguageCheck } from './language/check-post-language.js'
import { CandidateFates } from './candidate-fates.js'
import { LanguageModelFailed } from './language-model-failed.js'
import type { LanguageModel } from './language-model.js'
import { LanguageModelUnavailable } from './language-model-unavailable.js'
import type { LanguageModels } from './language-models.js'
import type { ItemStore } from './item-store.js'
import { SelectItems } from './selection/select-items.js'
import { WriteGeneratedText } from './writing/write-generated-text.js'
import { WritePost } from './writing/write-post.js'
import { WritingFailed } from './writing-failed.js'
import type { WrittenPostRepository } from './written-post.js'

/** The token of `WritingStage` among the providers. */
export const WRITING_STAGE = Symbol('WritingStage')

/** What the writing stage fills the fixed items with (11.10): the guarded data requests, their secret headers, and a bot's sources. */
export interface FixedItemSources {
  readonly requests: FixedItemRequests
  readonly headers: FixedItemHeaders
  /** The bot's sources for `searches` searches of its fixed items. */
  searchOf(
    bot: { readonly userId: string; readonly botId: string },
    sources: BotConfiguration['sources'],
    searches: number
  ): Promise<FixedItemSearch>
}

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
    private readonly keys: UserKeys,
    private readonly models: LanguageModels,
    private readonly items: ItemStore,
    private readonly posts: WrittenPostRepository,
    private readonly fixedSources: FixedItemSources,
    private readonly fixedRecords: FixedItemRecords,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly log: Logger
  ) {}

  /** `attempt` is the try of the run's writing, the first 1: a passing failure is tried again later inside the run's slot. */
  async handle(runId: string, attempt: number): Promise<void> {
    const run = await this.runs.begin(runId, STAGE.Writing)
    if (run === null) return
    let key: string | null = null
    try {
      const configuration = await this.bots.configurationOf(run.botId, run.botVersion)
      if (configuration === null || run.timeWindow === undefined)
        throw new WritingFailed('the run has no configuration or window')
      const opened = await this.keys.open(run.userId, API_KEY_PROVIDER.Gemini)
      if (opened === null) throw new WritingFailed("the bot's user has no key of Gemini")
      key = opened.key
      const model = this.models.modelOf(opened.key, opened.found)
      const preview = run.trigger === RUN_TRIGGER.Preview
      const digest = await this.takeStories(
        model,
        { botId: run.botId, userId: run.userId, runId, preview },
        configuration,
        run.timeWindow
      )
      if (digest === undefined) {
        await this.runs.complete(runId, STAGE.Writing, RUN_STATE.Rejected)
        return
      }
      for (const destination of configuration.destinations) {
        await this.write(model, { runId, botId: run.botId, destinationId: destination.id }, digest, {
          template: destination.template,
          window: run.timeWindow,
          configuration,
          preview
        })
      }
      await this.runs.complete(runId, STAGE.Writing, preview ? RUN_STATE.Previewed : undefined)
    } catch (error) {
      const clean = secretCleaner(key === null ? [] : [key])
      const passing =
        error instanceof LanguageModelUnavailable ||
        !(error instanceof WritingFailed || error instanceof LanguageModelFailed)
      const made = attempt - 1
      if (passing) {
        const waitMs = await this.waitBeforeLaterTry(run, made)
        if (waitMs !== undefined) throw new PassingFailure(clean(describeError(error)), waitMs)
      }
      const reason = clean(error instanceof WritingFailed ? error.reason : describeError(error))
      const later = made > 0 ? `, later tries made: ${String(made)}` : ''
      await this.runs.fail(runId, STAGE.Writing, `${reason}${later}`)
    }
  }

  private async waitBeforeLaterTry(run: StoredRun, made: number): Promise<number | undefined> {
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
      preview
    }: { readonly botId: string; readonly userId: string; readonly runId: string; readonly preview: boolean },
    configuration: BotConfiguration,
    window: TimeWindow
  ): Promise<Digest | undefined> {
    const items = fixedItemsOf(configuration)
    const searches = items.filter((item) => item.kind === FixedItemKind.Search).length
    const fixed = await new FillFixedItems(
      this.fixedSources.requests,
      this.fixedSources.headers,
      model,
      this.fixedRecords,
      this.log
    ).fill(items, {
      runId,
      botId,
      at: this.clock.now(),
      timeZone: configuration.timeZone,
      language: LANGUAGE_PACKS[configuration.language],
      search: () => this.fixedSources.searchOf({ userId, botId }, configuration.sources, searches)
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
      const unknown = await new DropKnownLinks(stored).drop(candidates)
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
    if (!preview) await stored.addRun(taken)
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

  /** The post of one destination: written by its template, checked for its language, rendered and kept. */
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
  ): Promise<void> {
    const now = this.clock.now()
    const writing = await this.writePost(model, digest, template, LANGUAGE_PACKS[configuration.language])
    const earlier = {
      lastGeneratedTexts: (count: number) =>
        this.posts.lastGeneratedTexts(at.botId, at.destinationId, Math.min(count, EARLIER_TEXTS))
    }
    const generated = await new WriteGeneratedText(model, earlier).write(template, now, {
      timeZone: configuration.timeZone,
      language: configuration.language
    })
    const generatedText = generated !== undefined && 'text' in generated ? generated.text : undefined
    const checked = await this.check(model, at.runId, digest, template, configuration, {
      summary: writing.summary?.text,
      generatedText
    })
    if (checked.verdict === LanguageVerdict.Rejected) {
      this.log.warn(
        { runId: at.runId, destinationId: at.destinationId, reason: checked.reason },
        'the post of a destination was rejected'
      )
      await this.runs.rejected(at.runId, at.destinationId)
      return
    }
    const shown = withItems(withoutItems(digest, new Set(checked.leftOut)), checked.items)
    const rendered = renderPost(
      shown,
      template,
      { at: now, window, timeZone: configuration.timeZone, language: configuration.language },
      {
        items: withTitleHighlights(writing.items, checked.titleHighlights),
        ...(writing.summary !== undefined &&
          checked.summary !== undefined && {
            summary: {
              text: checked.summary,
              highlights: checked.summaryHighlights ?? writing.summary.highlights
            }
          }),
        ...(checked.generatedText !== undefined && { generatedText: checked.generatedText })
      }
    )
    await this.posts.save({
      ...at,
      blocks: rendered.blocks,
      ...(rendered.media && { media: rendered.media }),
      // A preview's footer text was not published, so the next posts may still say it
      ...(!preview && checked.generatedText !== undefined && { generatedText: checked.generatedText }),
      createdAt: now
    })
  }

  /** What the model writes of a post; a model that gives no answer, or no usable one, leaves the post without it (0.1.0's rule). */
  private async writePost(
    model: LanguageModel,
    digest: Digest,
    template: PostTemplate,
    language: LanguagePack
  ): Promise<PostWriting> {
    try {
      return await new WritePost(model, this.log, language).write(digest, template)
    } catch (error) {
      if (!(error instanceof LanguageModelFailed)) throw error
      this.log.warn({ reason: error.message }, 'the post is written without what the model writes')
      return NO_WRITING
    }
  }

  /** The language check of the bot's post, by the rules of its language. */
  private check(
    model: LanguageModel,
    runId: string,
    digest: Digest,
    template: PostTemplate,
    configuration: BotConfiguration,
    written: { readonly summary?: string | undefined; readonly generatedText?: string | undefined }
  ): Promise<LanguageCheck> {
    const rules = languageRulesOf(configuration.language, configuration.languageNotes)
    return new CheckPostLanguage(model, rules, this.log).check(runId, digest.listed, template, written)
  }
}

/** The writing of the items with the highlights of the titles that the language check rewrote (I-95). */
function withTitleHighlights(
  items: ReadonlyMap<string, ItemWriting>,
  rewritten: ReadonlyMap<string, readonly Highlight[]>
): ReadonlyMap<string, ItemWriting> {
  return new Map([
    ...items,
    ...[...rewritten].map(([id, highlights]) => [id, { ...items.get(id), highlights }] as const)
  ])
}
