import { API_KEY_PROVIDER, type BotConfiguration } from '@quaerentor/contracts'
import {
  type Clock,
  type Logger,
  NO_READERS,
  type ReaderFeed,
  secretCleaner,
  ServiceKeysExhausted
} from '@quaerentor/kernel'
import type { RunKeys } from '../../service-keys/index.js'
import type { Bots } from '../../bots/index.js'
import { destinationsToRewrite, readersOfRun, type StoredRun } from '../../runs/index.js'
import { composeDigest, type Digest, withoutItems } from '../domain/digest.js'
import { LANGUAGE_PACKS } from '../domain/language-pack.js'
import type { Item } from '../domain/item.js'
import { resolvePlacement } from '../domain/topic-placement.js'
import { FixedItemKind, type FilledFixedItem, linkedByFixedItem } from '../domain/fixed-item.js'
import type { FixedItemSources } from './fixed-item-sources.js'
import { FillFixedItems } from './fixed-items/fill-fixed-items.js'
import type { FixedItemRecords } from './fixed-items/fixed-item-records.js'
import { fixedItemsOf } from './fixed-items/fixed-items-of.js'
import type { ItemStore } from './item-store.js'
import { LanguageModelFailed } from './language-model-failed.js'
import type { LanguageModel } from './language-model.js'
import { LanguageModelUnavailable } from './language-model-unavailable.js'
import type { LanguageModels } from './language-models.js'
import { WritingFailed } from './writing-failed.js'
import { type ComposedPost, composeDestinationPost } from './writing/destination-posts.js'
import type { WrittenPost, WrittenPostRepository } from './written-post.js'

/** The token of `PostRewriter` among the providers. */
export const POST_REWRITER = Symbol('PostRewriter')

/** What became of writing a run's post again. */
export type Rewritten =
  /** The posts were replaced; `rejected` names the destinations the language check left nothing for. */
  | { readonly version: number; readonly rejected: readonly string[] }
  /** Nothing changed: why, and whether it may pass by itself. */
  | { readonly failed: string; readonly passing: boolean }

/** Writes again the post of a run that reached no destination (the product's "A post that reached no destination"). */
export interface PostRewriter {
  /** With `refill`, what the run made of its fixed items is forgotten first; a later try of one resend goes on with what it filled. */
  rewrite(run: StoredRun, refill: boolean): Promise<Rewritten>
}

/**
 * Builds a run's post again from its stored stories, by the bot's settings of now: the listed stories grouped by topic and the skipped ones
 * kept skipped, the fixed items filled again for this moment, what the model writes and the language check done again, and the footer's
 * line as it was stored, without asking the model for a new one.
 */
export class RewritePosts implements PostRewriter {
  constructor(
    private readonly bots: Bots,
    private readonly keys: Pick<RunKeys, 'open'>,
    private readonly models: LanguageModels,
    private readonly items: ItemStore,
    private readonly posts: WrittenPostRepository,
    private readonly fixedSources: FixedItemSources,
    private readonly fixedRecords: FixedItemRecords,
    private readonly clock: Clock,
    private readonly log: Logger,
    /** The readers of a bot: the post of a digest whose owner's own chat is off is written again for them too (task 27.2). */
    private readonly readerFeed: ReaderFeed = NO_READERS
  ) {}

  async rewrite(run: StoredRun, refill: boolean): Promise<Rewritten> {
    const opened = await this.keys.open(run, API_KEY_PROVIDER.Gemini)
    if (opened === null) return { failed: "the bot's user has no key of Gemini", passing: false }
    const clean = secretCleaner([opened.key])
    try {
      return await this.write(run, this.models.modelOf(opened.key, opened.found, opened.fetch), refill)
    } catch (error) {
      if (error instanceof LanguageModelUnavailable)
        return { failed: clean(opened.named?.(String(error)) ?? String(error)), passing: true }
      if (error instanceof WritingFailed) return { failed: clean(error.reason), passing: false }
      if (error instanceof LanguageModelFailed)
        return { failed: clean(opened.named?.(String(error)) ?? String(error)), passing: false }
      // No key of the service has room left for a user on them: the post is not written again, and that is the reason; the user's own keys never go on
      if (error instanceof ServiceKeysExhausted) return { failed: clean(error.message), passing: false }
      throw error
    }
  }

  private async write(run: StoredRun, model: LanguageModel, refill: boolean): Promise<Rewritten> {
    // The bot's settings of now; a bot that is gone leaves the run's
    const newest = await this.bots.newestOf(run.userId, run.botId)
    const version = newest?.version ?? run.botVersion
    const configuration = newest?.configuration ?? (await this.bots.configurationOf(run.botId, run.botVersion))
    const original = await this.bots.configurationOf(run.botId, run.botVersion)
    const window = run.timeWindow
    if (configuration === null || original === null || window === undefined)
      throw new WritingFailed('the run has no configuration or window')
    // Nothing to write for would lose the posts that are kept
    if (configuration.destinations.length === 0) throw new WritingFailed('the bot has no destination')
    // The digest that was off when the run was written for its readers is still theirs, whatever it is now
    const readers =
      (await readersOfRun(this.readerFeed, configuration, run)) || (await readersOfRun(this.readerFeed, original, run))
    if (destinationsToRewrite(run, original, configuration, readers).length === 0)
      throw new WritingFailed('the bot has no channel to send to')
    const digest = await this.digestOf(run, model, original, configuration, refill)
    const written = new Map((await this.posts.ofRun(run.id)).map((post) => [post.destinationId, post]))
    const posts: WrittenPost[] = []
    const rejected: string[] = []
    for (const destination of destinationsToRewrite(run, original, configuration, readers)) {
      const at = { runId: run.id, botId: run.botId, destinationId: destination.id }
      const now = this.clock.now()
      // A destination added since the run shows the line another of its destinations had
      const stored = (written.get(destination.id) ?? [...written.values()][0])?.generatedText
      const post = await composeDestinationPost(
        model,
        this.log,
        digest,
        { ...at, template: destination.template, window, configuration, at: now },
        () => Promise.resolve({ text: stored })
      )
      if ('rejected' in post) rejected.push(destination.id)
      // Why a line fell back stays as the run's writing recorded it
      else posts.push(writtenPostOf(at, post, now))
    }
    await this.posts.replace(run.id, posts)
    return { version, rejected }
  }

  /** The digest of the run's stories: those its post listed, grouped by the topics of now when each still has its topic. */
  private async digestOf(
    run: StoredRun,
    model: LanguageModel,
    original: BotConfiguration,
    configuration: BotConfiguration,
    refill: boolean
  ): Promise<Digest> {
    const taken = await this.items.forRun(run.botId, run.id).ofThisRun()
    const listed = composeDigest(taken, original.topics, original.itemLimit)?.listed ?? []
    const topics = listed.every((item) => placedIn(item, configuration)) ? configuration.topics : original.topics
    const fixed = await this.fill(run, model, configuration, refill)
    const digest = composeDigest(listed, topics, Math.max(listed.length, 1), fixed)
    if (digest === undefined) throw new WritingFailed('the news of the post are not stored')
    const isListed = new Set(listed.map((item) => item.id))
    // A search fixed item filled anew may have chosen an article that the run listed
    const isLinked = linkedByFixedItem(fixed)
    return {
      ...withoutItems(digest, new Set(listed.filter(({ link }) => isLinked(link)).map((item) => item.id))),
      skipped: taken.filter((item) => !isListed.has(item.id) && !isLinked(item.link))
    }
  }

  private async fill(
    run: StoredRun,
    model: LanguageModel,
    configuration: BotConfiguration,
    refill: boolean
  ): Promise<readonly FilledFixedItem[]> {
    const items = fixedItemsOf(configuration)
    const searches = items.filter((item) => item.kind === FixedItemKind.Search).length
    // What the run made of its fixed items was of its own time: they are filled again, and recorded in its place
    if (refill) await this.fixedRecords.clear(run.id)
    const fixed = await new FillFixedItems(
      this.fixedSources.requests,
      this.fixedSources.secrets,
      model,
      this.fixedRecords,
      this.log
    ).fill(items, {
      runId: run.id,
      botId: run.botId,
      at: this.clock.now(),
      timeZone: configuration.timeZone,
      language: LANGUAGE_PACKS[configuration.language],
      search: () =>
        this.fixedSources.searchOf(
          { userId: run.userId, botId: run.botId, trigger: run.trigger },
          configuration.sources,
          searches
        )
    })
    return fixed.filled
  }
}

const placedIn = (item: Item, { topics }: BotConfiguration): boolean => {
  try {
    resolvePlacement(item.placement, topics)
    return true
  } catch {
    return false
  }
}

function writtenPostOf(
  at: Pick<WrittenPost, 'runId' | 'botId' | 'destinationId'>,
  { blocks, media, generatedText }: Exclude<ComposedPost, { readonly rejected: string }>,
  createdAt: Date
): WrittenPost {
  return { ...at, blocks, ...(media && { media }), ...(generatedText !== undefined && { generatedText }), createdAt }
}
