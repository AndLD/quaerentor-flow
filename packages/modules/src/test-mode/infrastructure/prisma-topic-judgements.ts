import { TOPIC_REFUSAL_KIND, type TopicRefusalKind, type TopicRefusals } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import { rollingWindowStart } from '../../plans/index.js'
import type { TopicJudgement, TopicJudgements, TopicVerdict } from '../application/topic-judgements.js'

/** The newest reported refusals that the admin area lists. */
const LISTED_REPORTS = 20

interface JudgementRow {
  readonly refused: boolean | null
  readonly kind: string | null
  readonly topic: string | null
  readonly reportedAt: Date | null
  readonly createdAt: Date
}

const judgementOf = ({ refused, kind, topic, reportedAt }: JudgementRow): TopicJudgement => ({
  refused,
  // Only this repository writes the column, from the typed constants
  kind: kind as TopicRefusalKind | null,
  topic,
  reported: reportedAt !== null
})

/** Whether a refusal of the model's provider is a day old: the settings are judged again then. */
const lapsed = ({ kind, createdAt }: JudgementRow, at: Date): boolean =>
  kind === TOPIC_REFUSAL_KIND.Provider && createdAt <= rollingWindowStart(at)

export class PrismaTopicJudgements implements TopicJudgements {
  constructor(private readonly database: Database) {}

  async find(userId: string, settingsHash: string, at: Date): Promise<TopicJudgement | null> {
    const row = await this.database.testTopicJudgement.findUnique({
      where: { userId_settingsHash: { userId, settingsHash } }
    })
    return row === null || lapsed(row, at) ? null : judgementOf(row)
  }

  countSince(userId: string, at: Date): Promise<number> {
    return this.database.testTopicJudgement.count({ where: { userId, createdAt: { gt: rollingWindowStart(at) } } })
  }

  claim(userId: string, settingsHash: string, at: Date, limit: number): Promise<TopicJudgement | null> {
    return this.database.$transaction(async (transaction) => {
      // The user's row is locked, as for the start of a run, so that the count and the insert are one
      await transaction.$queryRaw`select id from users where id = ${userId}::uuid for update`
      const row = await transaction.testTopicJudgement.findUnique({
        where: { userId_settingsHash: { userId, settingsHash } }
      })
      if (row !== null && !lapsed(row, at)) return judgementOf(row)
      const made = await transaction.testTopicJudgement.count({
        where: { userId, createdAt: { gt: rollingWindowStart(at) } }
      })
      if (made >= limit) return null
      const anew = { refused: null, kind: null, topic: null, reportedAt: null, createdAt: at }
      return judgementOf(
        await transaction.testTopicJudgement.upsert({
          where: { userId_settingsHash: { userId, settingsHash } },
          create: { userId, settingsHash, ...anew },
          update: anew
        })
      )
    })
  }

  async decide(userId: string, settingsHash: string, verdict: TopicVerdict, at: Date): Promise<void> {
    const data = verdict.refused
      ? { refused: true, kind: verdict.kind, topic: verdict.topic }
      : { refused: false, kind: null, topic: null }
    await this.database.testTopicJudgement.upsert({
      where: { userId_settingsHash: { userId, settingsHash } },
      create: { userId, settingsHash, createdAt: at, ...data },
      // A provider's refusal lapses a day after it was made
      update: verdict.refused && verdict.kind === TOPIC_REFUSAL_KIND.Provider ? { ...data, createdAt: at } : data
    })
  }

  async report(userId: string, settingsHash: string, at: Date): Promise<void> {
    await this.database.testTopicJudgement.updateMany({
      where: { userId, settingsHash, refused: true, reportedAt: null },
      data: { reportedAt: at }
    })
  }

  async refusals(): Promise<TopicRefusals> {
    const [refused, reported, reports] = await Promise.all([
      this.database.testTopicJudgement.groupBy({ by: ['kind'], where: { refused: true }, _count: { _all: true } }),
      this.database.testTopicJudgement.groupBy({
        by: ['kind'],
        where: { refused: true, reportedAt: { not: null } },
        _count: { _all: true }
      }),
      this.database.testTopicJudgement.findMany({
        where: { refused: true, reportedAt: { not: null } },
        orderBy: { reportedAt: 'desc' },
        take: LISTED_REPORTS,
        select: { userId: true, kind: true, reportedAt: true }
      })
    ])
    const counted = (rows: typeof refused, kind: TopicRefusalKind): number =>
      rows.find((row) => row.kind === kind)?._count._all ?? 0
    return {
      counts: Object.values(TOPIC_REFUSAL_KIND)
        .map((kind) => ({ kind, refused: counted(refused, kind), reported: counted(reported, kind) }))
        .filter((count) => count.refused > 0),
      reports: reports.map(({ userId, kind, reportedAt }) => ({
        userId,
        kind: kind as TopicRefusalKind,
        reportedAt: (reportedAt as Date).toISOString()
      }))
    }
  }
}
