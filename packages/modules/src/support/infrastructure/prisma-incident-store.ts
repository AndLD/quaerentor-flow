import { randomUUID } from 'node:crypto'
import {
  BOT_STATE,
  INCIDENT_RULES,
  INCIDENT_SEVERITY,
  INCIDENT_STATUS,
  type IncidentCleanup,
  type IncidentSeverity,
  type IncidentStatus
} from '@quaerentor/contracts'
import type { IncidentSignal, IncidentSource } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { SeverityFacts } from '../application/incident-rules.js'
import {
  INCIDENT_COUNTED,
  type IncidentCounted,
  type IncidentTimes,
  type IncidentQuery,
  type IncidentStore,
  type RecordedIncident,
  type StoredIncident,
  type StoredIncidentReach
} from '../application/incident-store.js'

/** The first key of the locks of the incidents' fingerprints, apart from every other advisory lock of the service. */
const FINGERPRINT_LOCKS = 18_003

/** The clean-up while no admin has set it: on, with the specification's days. */
const DEFAULT_CLEANUP: IncidentCleanup = { enabled: true, days: INCIDENT_RULES.cleanupDays }

type Transaction = Parameters<Parameters<Database['$transaction']>[0]>[0]

interface Row {
  readonly id: string
  readonly source: string
  readonly kind: string
  readonly place: string
  readonly fingerprint: string
  readonly status: string
  readonly severity: string
  readonly severityByHand: boolean
  readonly count: number
  readonly firstAt: Date
  readonly lastAt: Date
  readonly closedAt: Date | null
  readonly sentryIssue: string | null
  readonly assigneeId: string | null
}

interface Reach {
  readonly users: number
  readonly bots: number
}

// The checks of the table hold each of these to its list
const incidentOf = (row: Row, { users, bots }: Reach): StoredIncident => ({
  ...row,
  source: row.source as IncidentSource,
  status: row.status as IncidentStatus,
  severity: row.severity as IncidentSeverity,
  users,
  bots
})

const NO_REACH: Reach = { users: 0, bots: 0 }

/** The incidents in PostgreSQL; the hits are raw SQL, as Prisma knows neither the partial unique index nor the one with equal nulls. */
export class PrismaIncidentStore implements IncidentStore {
  constructor(private readonly database: Database) {}

  record(
    signal: IncidentSignal,
    fingerprint: string,
    times: IncidentTimes,
    severityOf: (facts: SeverityFacts, current: IncidentSeverity | null, byHand: boolean) => IncidentSeverity
  ): Promise<RecordedIncident> {
    return this.database.$transaction(async (transaction) => {
      // One writer counts a fingerprint at a time: two runners that see one failure at once make one incident
      await transaction.$executeRaw`select pg_advisory_xact_lock(${FINGERPRINT_LOCKS}::int, hashtext(${fingerprint}))`
      const { id, counted, before } = await this.counted(transaction, signal, fingerprint, times)
      // A bot counts only when the hit kept it: the bot of a route is the caller's word, and one of another user is left out
      const botKept =
        signal.userId !== undefined && (await this.hit(transaction, id, signal.userId, signal.botId ?? null, signal.at))
      const facts: SeverityFacts = {
        kind: signal.kind,
        usersWithinHour: await this.usersSince(transaction, id, times.manyUsersSince),
        everyBotOfAUser:
          signal.userId !== undefined && (await this.everyBotFails(transaction, signal.userId, times.manyUsersSince)),
        botHit: botKept
      }
      const row = await transaction.incident.findUniqueOrThrow({ where: { id } })
      const severity = severityOf(facts, before, row.severityByHand)
      const stored =
        severity === row.severity ? row : await transaction.incident.update({ where: { id }, data: { severity } })
      return { counted, severityBefore: before, incident: incidentOf(stored, await this.reachOf(transaction, id)) }
    })
  }

  /** The incident the failure is counted on, and how: the open one, else the closed one opened again, else a new one. */
  private async counted(
    transaction: Transaction,
    { source, kind, place, sentryIssue, at }: IncidentSignal,
    fingerprint: string,
    { reopensAfter, now }: IncidentTimes
  ): Promise<{ id: string; counted: IncidentCounted; before: IncidentSeverity | null }> {
    // One statement, so that the sweep, which takes no lock of the fingerprint, either closes the incident before it or sees it seen again.
    // Sentry's event is the first one: a repeat is the same failure, and its own event is found by the same issue in Sentry
    const [open] = await transaction.$queryRaw<{ id: string; severity: string }[]>`
      update incidents set count = count + 1, last_at = greatest(last_at, ${at}),
        sentry_issue = coalesce(sentry_issue, ${sentryIssue ?? null})
      where fingerprint = ${fingerprint} and status = ${INCIDENT_STATUS.Open}
      returning id, severity`
    if (open !== undefined) {
      return { id: open.id, counted: INCIDENT_COUNTED.Repeated, before: open.severity as IncidentSeverity }
    }
    const closed = await transaction.incident.findFirst({
      where: { fingerprint, status: INCIDENT_STATUS.Closed, closedAt: { gte: reopensAfter } },
      orderBy: { closedAt: 'desc' }
    })
    // Seen now, though a job that waited in its queue may tell of an older failure: a last time past the quiet hours would close it at once
    const reopened =
      closed !== null &&
      (
        await transaction.incident.updateMany({
          where: { id: closed.id, status: INCIDENT_STATUS.Closed },
          data: {
            status: INCIDENT_STATUS.Open,
            closedAt: null,
            count: { increment: 1 },
            lastAt: at > now ? at : now,
            ...(closed.sentryIssue === null && sentryIssue !== undefined && { sentryIssue })
          }
        })
      ).count === 1
    if (closed === null || !reopened) {
      const id = randomUUID()
      await transaction.incident.create({
        data: {
          id,
          source,
          kind,
          place,
          fingerprint,
          status: INCIDENT_STATUS.Open,
          severity: INCIDENT_SEVERITY.Low,
          firstAt: at,
          lastAt: at,
          ...(sentryIssue !== undefined && { sentryIssue })
        }
      })
      return { id, counted: INCIDENT_COUNTED.New, before: null }
    }
    return { id: closed.id, counted: INCIDENT_COUNTED.Reopened, before: closed.severity as IncidentSeverity }
  }

  /**
   * The user and the bot it hit, once each, when they are still there: a bot deleted meanwhile, or one of another user, leaves the hit to its
   * user alone. Whether the hit kept a bot.
   */
  private async hit(
    transaction: Transaction,
    incidentId: string,
    userId: string,
    botId: string | null,
    at: Date
  ): Promise<boolean> {
    const kept = await transaction.$queryRaw<{ botId: string | null }[]>`
      insert into incident_hits (id, incident_id, user_id, bot_id, first_at, last_at)
      select ${randomUUID()}::uuid, ${incidentId}::uuid, users.id, bots.id, ${at}, ${at}
      from users left join bots on bots.id = ${botId}::uuid and bots.user_id = users.id
      where users.id = ${userId}::uuid
      on conflict (incident_id, user_id, bot_id) do update set last_at = greatest(incident_hits.last_at, excluded.last_at)
      returning bot_id as "botId"`
    return kept.some(({ botId }) => botId !== null)
  }

  private async usersSince(transaction: Transaction, incidentId: string, since: Date): Promise<number> {
    // A count gives one row, whatever it counts
    const [row] = await transaction.$queryRaw<[{ users: number }]>`
      select count(distinct user_id)::int as users from incident_hits where incident_id = ${incidentId}::uuid and last_at >= ${since}`
    return row.users
  }

  /** Whether the user has two bots or more that are not paused, and an open incident hit each of them since `since`. */
  private async everyBotFails(transaction: Transaction, userId: string, since: Date): Promise<boolean> {
    const [row] = await transaction.$queryRaw<[{ bots: number; failing: number }]>`
      select count(*)::int as bots, count(*) filter (where exists (
        select 1 from incident_hits join incidents on incidents.id = incident_hits.incident_id
        where incident_hits.bot_id = bots.id and incidents.status = ${INCIDENT_STATUS.Open} and incident_hits.last_at >= ${since}
      ))::int as failing
      from bots where bots.user_id = ${userId}::uuid and bots.deleted_at is null and bots.state = ${BOT_STATE.Active}`
    return row.bots >= 2 && row.failing === row.bots
  }

  async closeQuiet(before: Date, at: Date): Promise<StoredIncident[]> {
    // One statement, so that a failure counted meanwhile keeps its incident open
    const closed = await this.database.$queryRaw<{ id: string }[]>`
      update incidents set status = ${INCIDENT_STATUS.Closed}, closed_at = ${at}
      where status = ${INCIDENT_STATUS.Open} and last_at < ${before} returning id`
    return this.byIds(closed.map(({ id }) => id))
  }

  async deleteClosed(before: Date): Promise<number> {
    const { count } = await this.database.incident.deleteMany({
      where: { status: INCIDENT_STATUS.Closed, closedAt: { lt: before } }
    })
    return count
  }

  async cleanup(): Promise<IncidentCleanup> {
    const row = await this.database.incidentCleanup.findUnique({ where: { id: 1 } })
    return row === null ? DEFAULT_CLEANUP : { enabled: row.enabled, days: row.days }
  }

  async setCleanup({ enabled, days }: IncidentCleanup, adminId: string, at: Date): Promise<IncidentCleanup> {
    const data = { enabled, days, changedAt: at, changedBy: adminId }
    const row = await this.database.incidentCleanup.upsert({
      where: { id: 1 },
      create: { id: 1, ...data },
      update: data
    })
    return { enabled: row.enabled, days: row.days }
  }

  async setSeverity(id: string, severity: IncidentSeverity): Promise<StoredIncident | null> {
    const changed = await this.database.incident.updateMany({ where: { id }, data: { severity, severityByHand: true } })
    return changed.count === 0 ? null : this.find(id)
  }

  async hitsOf(id: string, limit: number): Promise<StoredIncidentReach[]> {
    const hits = await this.database.incidentHit.findMany({
      where: { incidentId: id },
      orderBy: [{ lastAt: 'desc' }, { id: 'asc' }],
      take: limit,
      select: {
        firstAt: true,
        lastAt: true,
        user: { select: { id: true, email: true, name: true } },
        bot: { select: { id: true, name: true } }
      }
    })
    return hits.map(({ user, bot, firstAt, lastAt }) => ({
      userId: user.id,
      email: user.email,
      name: user.name,
      bot,
      firstAt,
      lastAt
    }))
  }

  async list({ status, severity, limit }: IncidentQuery): Promise<StoredIncident[]> {
    const rows = await this.database.incident.findMany({
      where: { ...(status !== undefined && { status }), ...(severity !== undefined && { severity }) },
      orderBy: [{ lastAt: 'desc' }, { id: 'asc' }],
      take: limit
    })
    return this.withReach(rows)
  }

  async find(id: string): Promise<StoredIncident | null> {
    const [found] = await this.byIds([id])
    return found ?? null
  }

  private async byIds(ids: readonly string[]): Promise<StoredIncident[]> {
    if (ids.length === 0) return []
    const rows = await this.database.incident.findMany({
      where: { id: { in: [...ids] } },
      orderBy: [{ lastAt: 'desc' }, { id: 'asc' }]
    })
    return this.withReach(rows)
  }

  private async withReach(rows: readonly Row[]): Promise<StoredIncident[]> {
    if (rows.length === 0) return []
    const reach = await this.database.$queryRaw<{ incidentId: string; users: number; bots: number }[]>`
      select incident_id as "incidentId", count(distinct user_id)::int as users, count(distinct bot_id)::int as bots
      from incident_hits where incident_id = any(${rows.map(({ id }) => id)}::uuid[]) group by incident_id`
    const of = new Map(reach.map(({ incidentId, users, bots }) => [incidentId, { users, bots }]))
    return rows.map((row) => incidentOf(row, of.get(row.id) ?? NO_REACH))
  }

  private async reachOf(transaction: Transaction, id: string): Promise<Reach> {
    const [row] = await transaction.$queryRaw<[Reach]>`
      select count(distinct user_id)::int as users, count(distinct bot_id)::int as bots
      from incident_hits where incident_id = ${id}::uuid`
    return row
  }
}
