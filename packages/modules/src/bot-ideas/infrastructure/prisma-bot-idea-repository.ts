import { type BotIdea, type BotLanguage, IDEA_STATE, type IdeaState } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import { rollingWindowStart } from '../../plans/index.js'
import {
  type BotIdeaRepository,
  IDEA_FULL,
  type IdeaFull,
  type IdeaLimits,
  type IdeaOutcome,
  type IdeaStanding,
  type StoredIdea
} from '../application/bot-idea-repository.js'
import { type WindowedIdea, windowOf } from '../application/idea-window.js'

export class PrismaBotIdeaRepository implements BotIdeaRepository {
  constructor(private readonly database: Database) {}

  add(idea: StoredIdea, at: Date, limits: IdeaLimits): Promise<IdeaFull | null> {
    return this.database.$transaction(async (transaction) => {
      // One request of all users at a time, so that the counts and the insert are one; a request is rare and the transaction short
      await transaction.$executeRaw`select pg_advisory_xact_lock(hashtext('bot_ideas'))`
      // The day's counts are of what is left
      await transaction.botIdea.deleteMany({ where: { createdAt: { lte: rollingWindowStart(at) } } })
      const window = windowOf(await this.userIdeas(transaction, idea.userId), at)
      if (window.used >= limits.ideasPerUserADay) return IDEA_FULL.User
      if (!idea.ownKey && (await this.serviceIsFull(transaction, limits))) return IDEA_FULL.Service
      await transaction.botIdea.create({
        data: {
          ...idea,
          language: idea.language ?? null,
          state: IDEA_STATE.Thinking,
          createdAt: at,
          windowStart: window.startedAt ?? at
        }
      })
      return null
    })
  }

  async standing(userId: string, at: Date, limits: IdeaLimits): Promise<IdeaStanding> {
    // Read between deletions: a request a day old is gone from the rows and from the counts alike
    const live = await this.database.botIdea.findMany({
      where: { createdAt: { gt: rollingWindowStart(at) }, OR: [{ userId }, { ownKey: false }] },
      select: { userId: true, ownKey: true, createdAt: true, windowStart: true }
    })
    return {
      ...windowOf(
        live.filter((each) => each.userId === userId),
        at
      ),
      serviceFull: live.filter((each) => !each.ownKey).length >= limits.ideasADay
    }
  }

  /** The user's requests of the last day, which are all that a window of a day can hold. */
  private userIdeas(database: Pick<Database, 'botIdea'>, userId: string): Promise<WindowedIdea[]> {
    return database.botIdea.findMany({
      where: { userId },
      select: { createdAt: true, windowStart: true }
    })
  }

  private async serviceIsFull(database: Pick<Database, 'botIdea'>, limits: IdeaLimits): Promise<boolean> {
    return (await database.botIdea.count({ where: { ownKey: false } })) >= limits.ideasADay
  }

  async find(userId: string, id: string): Promise<BotIdea | null> {
    const row = await this.database.botIdea.findFirst({ where: { id, userId } })
    if (row === null) return null
    // Only this repository writes the columns, from the typed constants and a validated outcome
    const answer = (row.answer ?? {}) as Omit<IdeaOutcome, 'state'>
    return { id: row.id, sentence: row.sentence, state: row.state as IdeaState, ...answer }
  }

  async take(id: string): Promise<StoredIdea | null> {
    // One conditional update: of two deliveries of a job, one finds the request untaken
    const { count } = await this.database.botIdea.updateMany({
      where: { id, state: IDEA_STATE.Thinking, taken: false },
      data: { taken: true }
    })
    if (count === 0) return null
    const { userId, sentence, language, ownKey, maxTopics } = await this.database.botIdea.findUniqueOrThrow({
      where: { id }
    })
    return {
      id,
      userId,
      sentence,
      language: (language ?? undefined) as BotLanguage | undefined,
      ownKey,
      maxTopics
    }
  }

  async decide(id: string, { state, ...answer }: IdeaOutcome): Promise<void> {
    await this.database.botIdea.updateMany({ where: { id }, data: { state, answer } })
  }

  async prune(at: Date): Promise<void> {
    await this.database.botIdea.deleteMany({ where: { createdAt: { lte: rollingWindowStart(at) } } })
  }
}
