import type { BotConfiguration } from '@quaerentor/contracts'
import type { SKIP_REASON } from '@quaerentor/kernel'
import type { StoredRun } from './stored-run.js'

/** The token of `TopicGate` among the providers, which the runner's composition provides. */
export const TOPIC_GATE = Symbol('TopicGate')

/** Why the topics of a run stop it. */
export type TopicStop =
  typeof SKIP_REASON.TopicRefused | typeof SKIP_REASON.JudgementsUsed | typeof SKIP_REASON.TestClosed

type RunJudged = Pick<StoredRun, 'userId' | 'trigger'>

/**
 * The judgement of a run's topics where the service spends its own keys on it (record 0013, topics that are not served): a test run's, before
 * it searches. A run of a user's own keys is the user's matter, and is never judged.
 */
export interface TopicGate {
  /** Why the run stops here, or nothing when it goes on. */
  judge(run: RunJudged, configuration: BotConfiguration): Promise<TopicStop | null>
  /** Keeps that the model's provider refused what the run sent by its own rules, which refuses these settings as a topic does. */
  refusedByProvider(run: RunJudged, configuration: BotConfiguration): Promise<void>
}
