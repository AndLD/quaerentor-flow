import {
  MAINTENANCE_MAX_ANNOUNCE_DAYS,
  MAINTENANCE_STATUS,
  type MaintenanceState,
  type StartMaintenance
} from '@quaerentor/contracts'
import {
  type Clock,
  type Logger,
  NOTIFICATION_KIND,
  type NoticeParams,
  type NotificationKind
} from '@quaerentor/kernel'
import type { Notices } from '../../notifications/index.js'
import type { Maintenance } from '../domain/maintenance.js'
import type { MaintenanceRepository } from './maintenance-repository.js'
import { statusOf } from './maintenance-status.js'

/** The token of `MaintenanceMode` among the providers. */
export const MAINTENANCE_MODE = Symbol('MaintenanceMode')

/** Why a maintenance is not started or ended. */
export const MAINTENANCE_REFUSAL = {
  /** One is announced or on already. */
  Exists: 'exists',
  /** There is none to end. */
  None: 'none',
  /** A time in the past, too far ahead, or an end that is not after the start. */
  Time: 'time'
} as const

export type MaintenanceRefusal = (typeof MAINTENANCE_REFUSAL)[keyof typeof MAINTENANCE_REFUSAL]

/** A start that is this near, or already behind, is a start at once: a clock that is a little off does not refuse an admin's "now". */
const AT_ONCE_MS = 60_000
const DAY_MS = 86_400_000

/** What the users are told of a maintenance: when it starts and when it is expected to end. */
const paramsOf = ({ startsAt, expectedEnd }: Maintenance): NoticeParams => ({
  startsAt: startsAt.toISOString(),
  ...(expectedEnd !== null && { expectedEnd: expectedEnd.toISOString() })
})

/** The key under which a stage of a maintenance is told, the same each time, so that a person is told once; the setting tells it from another maintenance. */
const keyOf = (stage: string, { setAt }: Maintenance): string => `maintenance-${stage}-${String(setAt.getTime())}`

/**
 * The maintenance mode (task 14.6, the product specification's page on the website): started at once or announced for a time, with an optional
 * time of the expected end, until an admin ends or cancels it. Nothing is cached: every call reads the store, so that a start or an end
 * works at once. What cannot be read is no maintenance, so that a failing store never shuts the website too.
 */
export class MaintenanceMode {
  constructor(
    private readonly repository: MaintenanceRepository,
    private readonly notices: Pick<Notices, 'tellAll'>,
    private readonly clock: Clock,
    private readonly logger: Logger
  ) {}

  /** Where the maintenance is, for everyone who asks. */
  async state(): Promise<MaintenanceState> {
    return this.stateOf(await this.readOrNone())
  }

  /** Whether the website is under maintenance now: the pages show its page and the API refuses changes. */
  async isActive(): Promise<boolean> {
    return (await this.state()).status === MAINTENANCE_STATUS.Active
  }

  /**
   * Starts a maintenance at once, or announces it for a time to come. The users are told: of a start at once by the next look of `settle`
   * (at once, here), of an announced one now. A failure to tell is logged and never fails what was saved.
   */
  async start({
    startsAt,
    expectedEnd,
    alsoByEmail
  }: StartMaintenance): Promise<MaintenanceState | MaintenanceRefusal> {
    const now = this.clock.now()
    if ((await this.repository.read()) !== null) return MAINTENANCE_REFUSAL.Exists
    const requested = startsAt == null ? null : new Date(startsAt)
    const atOnce = requested === null || requested.getTime() <= now.getTime() + AT_ONCE_MS
    const start = atOnce ? now : requested
    const end = expectedEnd == null ? null : new Date(expectedEnd)
    const tooFar = start.getTime() > now.getTime() + MAINTENANCE_MAX_ANNOUNCE_DAYS * DAY_MS
    // A start in the past is refused, but only when it is clearly a mistake: a minute's slack is "now"
    const past = requested !== null && requested.getTime() < now.getTime() - AT_ONCE_MS
    if (tooFar || past || (end !== null && end.getTime() <= start.getTime())) return MAINTENANCE_REFUSAL.Time
    const maintenance: Maintenance = {
      startsAt: start,
      expectedEnd: end,
      startTold: false,
      setAt: now,
      emailChoice: alsoByEmail ?? null
    }
    await this.repository.save(maintenance)
    if (atOnce) await this.settle()
    else await this.tell(NOTIFICATION_KIND.MaintenanceAnnounced, 'announced', maintenance)
    return this.stateOf(maintenance)
  }

  /**
   * Ends the maintenance that is on, or cancels the announced one, and tells the users. A maintenance that is on whose start the users were not
   * told yet (the look of `settle` was late) is cancelled to them: it never began for them.
   */
  async end(): Promise<MaintenanceState | MaintenanceRefusal> {
    const maintenance = await this.repository.read()
    if (maintenance === null) return MAINTENANCE_REFUSAL.None
    if (!(await this.repository.clear(maintenance.setAt, this.clock.now()))) return MAINTENANCE_REFUSAL.None
    const began = statusOf(maintenance, this.clock.now()) === MAINTENANCE_STATUS.Active && maintenance.startTold
    await this.tell(
      began ? NOTIFICATION_KIND.MaintenanceEnded : NOTIFICATION_KIND.MaintenanceCancelled,
      began ? 'ended' : 'cancelled',
      maintenance
    )
    return this.stateOf(null)
  }

  /**
   * The look at a scheduled maintenance, which the service makes every minute: when its time has come, the users are told that it started,
   * once. A failure to tell leaves it for the next look, and the key keeps a person from being told twice.
   */
  async settle(): Promise<void> {
    const maintenance = await this.readOrNone()
    if (
      maintenance === null ||
      maintenance.startTold ||
      statusOf(maintenance, this.clock.now()) !== MAINTENANCE_STATUS.Active
    ) {
      return
    }
    if (await this.tell(NOTIFICATION_KIND.MaintenanceStarted, 'started', maintenance)) {
      await this.repository.markStartTold(maintenance.setAt)
    }
  }

  /** Tells every user a stage of the maintenance; false, logged, when it could not be done. */
  private async tell(kind: NotificationKind, stage: string, maintenance: Maintenance): Promise<boolean> {
    try {
      await this.notices.tellAll(
        kind,
        paramsOf(maintenance),
        keyOf(stage, maintenance),
        maintenance.emailChoice ?? undefined
      )
      return true
    } catch (error) {
      this.logger.error({ error: String(error), kind }, 'The users could not be told of the maintenance')
      return false
    }
  }

  private stateOf(maintenance: Maintenance | null): MaintenanceState {
    return {
      status: statusOf(maintenance, this.clock.now()),
      startsAt: maintenance?.startsAt.toISOString() ?? null,
      expectedEnd: maintenance?.expectedEnd?.toISOString() ?? null
    }
  }

  private async readOrNone(): Promise<Maintenance | null> {
    try {
      return await this.repository.read()
    } catch (error) {
      this.logger.error({ error: String(error) }, 'The maintenance mode could not be read: there is none')
      return null
    }
  }
}
