import { API_KEY_PROVIDER, type BotConfiguration, NETWORK, TOPIC_REFUSAL_KIND } from '@quaerentor/contracts'
import {
  type Clock,
  NO_READERS,
  type ReaderFeed,
  sendsPost,
  RUN_TRIGGER,
  ServiceKeysExhausted,
  SKIP_REASON
} from '@quaerentor/kernel'
import { destinationsOfRun, readersGetPost, type StoredRun, type TopicGate, type TopicStop } from '../../runs/index.js'
import type { RunKeys } from '../../service-keys/index.js'
import { type LanguageModel, LanguageModelContentBlocked, type LanguageModels } from '../../writing/index.js'
import type { DigestAvailability } from './digest-availability.js'
import { judgedSettingsOf, settingsHashOf } from './judged-settings.js'
import { LONGEST_REFUSED_TOPIC, NO_REFUSAL, TOPIC_RULES, topicJudgementSchema } from './topic-rules.js'
import type { TopicJudgements, TopicVerdict } from './topic-judgements.js'

type RunJudged = Pick<StoredRun, 'userId' | 'trigger' | 'destinationId'> & { readonly botId?: string }

const PROVIDER_REFUSED: TopicVerdict = { refused: true, kind: TOPIC_REFUSAL_KIND.Provider, topic: '' }

/**
 * The judgement of a test run's topics (record 0013): once for the settings of a user's bot, by the model on a key of the service, before the
 * run searches. A user has a number of judgements in a day, so that changing the settings again and again spends no key without end.
 */
export class TopicJudge implements TopicGate {
  constructor(
    private readonly judgements: Pick<TopicJudgements, 'claim' | 'decide'>,
    private readonly keys: Pick<RunKeys, 'open'>,
    private readonly models: LanguageModels,
    private readonly perUserADay: () => Promise<number>,
    private readonly clock: Clock,
    private readonly closures: { isClosed(userId: string): Promise<boolean> },
    private readonly digests: DigestAvailability,
    /** The readers of a bot, who get the digest though its owner has no chat of their own (task 27.2). */
    private readonly readers: ReaderFeed = NO_READERS
  ) {}

  async judge(run: RunJudged, configuration: BotConfiguration): Promise<TopicStop | null> {
    if (run.trigger !== RUN_TRIGGER.Test) return this.digestStop(run, configuration)
    // Closed since the run was asked for: nothing of the service's is spent on it
    if (await this.closures.isClosed(run.userId)) return SKIP_REASON.TestClosed
    const hash = settingsHashOf(configuration)
    const known = await this.judgements.claim(run.userId, hash, this.clock.now(), await this.perUserADay())
    if (known === null) return SKIP_REASON.JudgementsUsed
    if (known.refused !== null) return known.refused ? SKIP_REASON.TopicRefused : null
    const opened = await this.keys.open(run, API_KEY_PROVIDER.Gemini)
    if (opened === null) throw new ServiceKeysExhausted(API_KEY_PROVIDER.Gemini)
    const verdict = await this.ask(this.models.modelOf(opened.key, opened.found, opened.fetch), configuration)
    await this.judgements.decide(run.userId, hash, verdict, this.clock.now())
    return verdict.refused ? SKIP_REASON.TopicRefused : null
  }

  /** A run that publishes to the digest alone starts nothing while the digest cannot go out: no item is lost and no key is spent. */
  private async digestStop(run: RunJudged, configuration: BotConfiguration): Promise<TopicStop | null> {
    const destinations = destinationsOfRun(configuration, run)
    const digestAlone = destinations.length > 0 && destinations.every(({ network }) => network === NETWORK.Digest)
    if (!digestAlone || !sendsPost(run.trigger)) return null
    // The owner's own chat is not needed while the bot has readers who get the post (I-238: the test post of the digest too, in its test mode)
    const readers =
      run.botId !== undefined &&
      destinations.some((destination) => readersGetPost(destination, run)) &&
      (await this.readers.audienceOf(run.botId, run.userId)).readers.length > 0
    return (await this.digests.unavailable(run.userId, !readers)) ? SKIP_REASON.DigestUnavailable : null
  }

  async digestAllowed(run: RunJudged, configuration: BotConfiguration): Promise<boolean> {
    const hash = settingsHashOf(configuration)
    // On the user's own key: the service's judgements of the day are not spent, and the verdict of a test run is the same one
    const known = await this.judgements.claim(run.userId, hash, this.clock.now(), Number.MAX_SAFE_INTEGER)
    if (known !== null && known.refused !== null) return !known.refused
    const opened = await this.keys.open(run, API_KEY_PROVIDER.Gemini)
    if (opened === null) throw new Error('the user has no key of Gemini to judge the topics with')
    const verdict = await this.ask(this.models.modelOf(opened.key, opened.found, opened.fetch), configuration)
    await this.judgements.decide(run.userId, hash, verdict, this.clock.now())
    return !verdict.refused
  }

  async refusedByProvider(run: RunJudged, configuration: BotConfiguration): Promise<void> {
    await this.judgements.decide(run.userId, settingsHashOf(configuration), PROVIDER_REFUSED, this.clock.now())
  }

  private async ask(model: LanguageModel, configuration: BotConfiguration): Promise<TopicVerdict> {
    try {
      const { kind, topic } = await model.generateStructured({
        instruction: TOPIC_RULES,
        input: judgedSettingsOf(configuration),
        answer: topicJudgementSchema,
        secondModelOnRefusal: true
      })
      if (kind === NO_REFUSAL) return { refused: false }
      return { refused: true, kind, topic: topic.slice(0, LONGEST_REFUSED_TOPIC) }
    } catch (error) {
      // What the provider refuses by its own rules counts as refused, and not as a failure
      if (error instanceof LanguageModelContentBlocked) return PROVIDER_REFUSED
      throw error
    }
  }
}
