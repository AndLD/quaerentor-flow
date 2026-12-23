import {
  type ApiKeyProvider,
  SERVICE_BOT_CHECK,
  SERVICE_CHECK_REASON,
  SERVICE_WATCH_TASK,
  type ServiceCheckReason,
  serviceWatchQueue
} from '@quaerentor/contracts'
import {
  type Clock,
  type JobQueue,
  type Logger,
  type Notice,
  type Notifier,
  NOTIFICATION_KIND,
  type SecretCipher
} from '@quaerentor/kernel'
import { API_KEY_VERDICT, type ApiKeyCheck } from '../../accounts/index.js'
import {
  KEY_OUT_REASON,
  keyPeriodOf,
  outIn,
  serviceKeyPlace,
  type ServiceKeyRepository,
  type StoredServiceKey
} from '../../service-keys/index.js'
import type { DigestChats } from '../../bots/index.js'
import type { ServiceCheckStore } from './service-check-store.js'

/** A key is near its cap from this share of it on (task 21.7). */
export const KEY_NEAR_CAP = 0.8

/** What of an error is logged: its kind alone, as a message could hold what it was asked with. */
const nameOf = (error: unknown): string => (error instanceof Error ? error.name : 'unknown')

/** A failed look is the second in a row when the look before it failed within this time: two looks, and the wait of a queue's delay. */
export const SECOND_LOOK_WITHIN_MS = 40 * 60_000

const LOOK_SCHEDULE = { cron: '*/15 * * * *', timeZone: 'UTC' }
const DIGESTS_SCHEDULE = { cron: '* * * * *', timeZone: 'UTC' }

/** Whether the service's Telegram bot answers, and why not. */
export interface BotCheck {
  check(): Promise<ServiceCheckReason | null>
}

/** The token of `ServiceWatch` among the providers. */
export const SERVICE_WATCH = Symbol('ServiceWatch')

/**
 * The runners' look at the service's own keys and Telegram bot (task 21.7): each checked by a request that costs nothing, its share of its
 * cap read, and the admins told once of a failed check, of a key near its cap and of a spent one, until each ends.
 */
export class ServiceWatch {
  constructor(
    private readonly keys: Pick<ServiceKeyRepository, 'list' | 'usageOf'>,
    private readonly cipher: SecretCipher,
    private readonly check: ApiKeyCheck,
    /** None where the runner has no token of the bot. */
    private readonly bot: BotCheck | null,
    private readonly checks: ServiceCheckStore,
    private readonly notifier: Notifier,
    private readonly queue: Pick<JobQueue, 'schedule'>,
    private readonly clock: Clock,
    private readonly log: Logger,
    /** The users of a digest, told while the bot does not answer, and the bots whose chat was left (task 21.13). */
    private readonly digests: Pick<DigestChats, 'sweep' | 'serviceBot'>
  ) {}

  async schedule(): Promise<void> {
    await this.queue.schedule(serviceWatchQueue, SERVICE_WATCH_TASK.Look, LOOK_SCHEDULE, {
      task: SERVICE_WATCH_TASK.Look
    })
    await this.queue.schedule(serviceWatchQueue, SERVICE_WATCH_TASK.Digests, DIGESTS_SCHEDULE, {
      task: SERVICE_WATCH_TASK.Digests
    })
  }

  /** Pauses the bots whose digest has no chat left, and brings back those whose user joined again, each minute. */
  async sweepDigests(): Promise<void> {
    try {
      const { paused, resumed } = await this.digests.sweep()
      if (paused + resumed > 0) this.log.info({ paused, resumed }, 'the bots of the digests were swept')
    } catch (error) {
      this.log.error({ error: nameOf(error) }, 'the bots of the digests were not swept')
    }
  }

  async look(): Promise<void> {
    for (const key of await this.keys.list()) await this.alone(key.id, () => this.lookAtKey(key))
    const { bot } = this
    if (bot === null) return
    await this.alone(SERVICE_BOT_CHECK, async () => {
      const reason = await bot.check()
      const failing = await this.checked(SERVICE_BOT_CHECK, 'Telegram bot', reason)
      // The users of the digests are told of a bot that fails for good, as the admins are, and not of a single look
      if (failing !== undefined) await this.digests.serviceBot(failing)
    })
  }

  /** One key's or the bot's look, whose failure (of the store, say) stops none of the others. */
  private async alone(target: string, look: () => Promise<void>): Promise<void> {
    try {
      await look()
    } catch (error) {
      this.log.error({ target, error: nameOf(error) }, 'a key or the bot of the service was not looked at')
    }
  }

  private async lookAtKey(key: StoredServiceKey): Promise<void> {
    const { id, provider, label, cap, out } = key
    const name = `${provider} key “${label}”`
    await this.checked(id, name, await this.reasonOf(provider, key))
    const period = keyPeriodOf(provider, this.clock.now())
    const { requests } = await this.keys.usageOf(id, period)
    const spent = requests >= cap || outIn(out, period) === KEY_OUT_REASON.Spent
    const percent = spent ? 100 : Math.floor((requests / cap) * 100)
    await this.tell(`service-key-cap:${id}`, spent || requests >= cap * KEY_NEAR_CAP, {
      kind: NOTIFICATION_KIND.ServiceKeyNearCap,
      params: { name, percent }
    })
    await this.tell(`service-key-spent:${id}`, spent, { kind: NOTIFICATION_KIND.ServiceKeySpent, params: { name } })
  }

  /** A key that cannot be opened or asked about is one that nothing is known of: a check that failed as unavailable. */
  private async reasonOf(
    provider: ApiKeyProvider,
    { id, record }: StoredServiceKey
  ): Promise<ServiceCheckReason | null> {
    try {
      const verdict = await this.check.verdictOf(provider, this.cipher.decrypt(record, serviceKeyPlace(id)))
      if (verdict === API_KEY_VERDICT.Refused) return SERVICE_CHECK_REASON.Refused
      return verdict === API_KEY_VERDICT.Unavailable ? SERVICE_CHECK_REASON.Unavailable : null
    } catch (error) {
      this.log.warn({ serviceKey: id, error: nameOf(error) }, 'a key could not be checked')
      return SERVICE_CHECK_REASON.Unavailable
    }
  }

  /**
   * Records the look, and tells the admins of a check that fails for good: one that is refused at once, and one that is unavailable when
   * the look before failed too, as a single request that nobody answers is a network that blinked (I-150). A passed look ends the alarm.
   * Answers whether the check fails, or `undefined` when one unavailable look leaves it open.
   */
  private async checked(target: string, name: string, reason: ServiceCheckReason | null): Promise<boolean | undefined> {
    const now = this.clock.now()
    const before = await this.checks.lastFailure(target)
    await this.checks.record(target, now, reason)
    const failing = reason !== null
    const again = before !== null && now.getTime() - before.getTime() <= SECOND_LOOK_WITHIN_MS
    if (reason === SERVICE_CHECK_REASON.Unavailable && !again) return undefined
    await this.tell(`service-check:${target}`, failing, {
      kind: NOTIFICATION_KIND.ServiceCheckFailed,
      params: { name }
    })
    return failing
  }

  private tell(name: string, goingOn: boolean, notice: Notice): Promise<void> {
    return goingOn ? this.notifier.raise(name, notice) : this.notifier.end(name, notice)
  }
}
