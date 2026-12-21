import { API_KEY_PROVIDER, type BotConfiguration, TOPIC_REFUSAL_KIND } from '@quaerentor/contracts'
import { type Clock, RUN_TRIGGER, ServiceKeysExhausted, SKIP_REASON } from '@quaerentor/kernel'
import type { StoredRun, TopicGate, TopicStop } from '../../runs/index.js'
import type { RunKeys } from '../../service-keys/index.js'
import { type LanguageModel, LanguageModelContentBlocked, type LanguageModels } from '../../writing/index.js'
import { judgedSettingsOf, settingsHashOf } from './judged-settings.js'
import { LONGEST_REFUSED_TOPIC, NO_REFUSAL, TOPIC_RULES, topicJudgementSchema } from './topic-rules.js'
import type { TopicJudgements, TopicVerdict } from './topic-judgements.js'

type RunJudged = Pick<StoredRun, 'userId' | 'trigger'>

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
    private readonly closures: { isClosed(userId: string): Promise<boolean> }
  ) {}

  async judge(run: RunJudged, configuration: BotConfiguration): Promise<TopicStop | null> {
    if (run.trigger !== RUN_TRIGGER.Test) return null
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
