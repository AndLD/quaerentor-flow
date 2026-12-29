import { randomUUID } from 'node:crypto'
import {
  API_KEY_PROVIDER,
  type ApiKeyProvider,
  botIdeaQueue,
  type BotIdea,
  type CreateBotIdea,
  IDEA_STATE,
  type IdeaAllowance
} from '@quaerentor/contracts'
import { type Limit, SENTENCE_LENGTH, UNLIMITED } from '@quaerentor/contracts'
import { type Clock, failed, type JobQueue, type Result, succeeded } from '@quaerentor/kernel'
import type { TestFailure, TestMode } from '../../test-mode/index.js'
import { type BotIdeaRepository, IDEA_FULL, type IdeaLimits } from './bot-idea-repository.js'

/** Why no request of the model is made, beside what refuses a key of the service. */
export const IDEA_FAILURE = {
  /** The user's requests of the rolling 24 hours are used up. */
  Used: 'ideas-used',
  /** The service's requests of the day on its own keys are used up. */
  Busy: 'ideas-busy'
} as const

/** A sentence longer than the user's limit of their plan (I-227): no request is made, and the limit is named. */
export interface SentenceTooLong {
  readonly tooLong: true
  /** The most characters that the user's limit allows. */
  readonly limit: number
}

export type IdeaFailure = (typeof IDEA_FAILURE)[keyof typeof IDEA_FAILURE] | TestFailure | SentenceTooLong

/** The token of `BotIdeas` among the providers. */
export const BOT_IDEAS = Symbol('BotIdeas')

/** The topics of a proposal for a user whose topics are unlimited: the most that a plan of the service gives. */
const MAX_IDEA_TOPICS = 12

/** The API's side of a bot set up from a sentence (task 21.9): the request is kept and queued, and its answer read. */
export class BotIdeas {
  constructor(
    private readonly repository: BotIdeaRepository,
    private readonly keys: { list(userId: string): Promise<readonly { readonly provider: ApiKeyProvider }[]> },
    private readonly testMode: Pick<TestMode, 'refusalOfServiceKey'>,
    private readonly plans: {
      limitsOf(userId: string): Promise<{ readonly topicsPerBot: Limit; readonly sentenceLength: number }>
    },
    private readonly queue: Pick<JobQueue, 'send'>,
    private readonly limits: () => Promise<IdeaLimits>,
    private readonly clock: Clock,
    private readonly serviceKeys: { isOn(userId: string): Promise<boolean> }
  ) {}

  /**
   * A user with a key of their own spends it, unless an admin put them on the service's keys (task 13.21), whose keys of their own are not used;
   * every other request spends the service's, under the test mode's rules.
   */
  async create(
    user: { readonly id: string; readonly timeZone: string },
    { sentence, language, timeZone }: CreateBotIdea
  ): Promise<Result<BotIdea, IdeaFailure>> {
    // The user's own limit decides, before anything is spent; the contract holds the most that anyone may send
    const { topicsPerBot, sentenceLength } = await this.plans.limitsOf(user.id)
    const longest = Math.min(sentenceLength, SENTENCE_LENGTH.max)
    if (sentence.length > longest) return failed({ tooLong: true, limit: longest })
    const ownKey = await this.spendsOwnKey(user.id)
    if (!ownKey) {
      const refused = await this.testMode.refusalOfServiceKey(user, timeZone)
      if (refused !== null) return failed(refused)
    }
    const id = randomUUID()
    const idea = {
      id,
      userId: user.id,
      sentence,
      language,
      ownKey,
      maxTopics: topicsPerBot === UNLIMITED ? MAX_IDEA_TOPICS : topicsPerBot
    }
    const full = await this.repository.add(idea, this.clock.now(), await this.limits())
    if (full !== null) return failed(full === IDEA_FULL.User ? IDEA_FAILURE.Used : IDEA_FAILURE.Busy)
    await this.queue.send(botIdeaQueue, { ideaId: id }, { id })
    return succeeded({ id, state: IDEA_STATE.Thinking, sentence })
  }

  /**
   * What the user has left of the requests in their window, and whether the service's own are used up for them (I-237): no number of the
   * service's is told, and a user who spends a key of their own is never held by the service's day.
   */
  async allowance(userId: string): Promise<IdeaAllowance> {
    const at = this.clock.now()
    const limits = await this.limits()
    const standing = await this.repository.standing(userId, at, limits)
    const most = limits.ideasPerUserADay
    return {
      most,
      left: Math.max(0, most - standing.used),
      resetsAt: standing.endsAt === null ? null : standing.endsAt.toISOString(),
      serviceUsedUp: standing.serviceFull && !(await this.spendsOwnKey(userId)),
      readAt: at.toISOString()
    }
  }

  /** The user's own key of Gemini is spent, unless an admin put them on the service's keys (13.21), whose keys of their own are not used. */
  private async spendsOwnKey(userId: string): Promise<boolean> {
    return (
      !(await this.serviceKeys.isOn(userId)) &&
      (await this.keys.list(userId)).some(({ provider }) => provider === API_KEY_PROVIDER.Gemini)
    )
  }

  read(userId: string, id: string): Promise<BotIdea | null> {
    return this.repository.find(userId, id)
  }
}
