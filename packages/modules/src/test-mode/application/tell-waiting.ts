import { API_KEY_PROVIDER, TEST_WAIT_TASK, testWaitQueue } from '@quaerentor/contracts'
import { type Clock, type JobQueue, NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import { rollingWindowStart } from '../../plans/index.js'
import type { Runs } from '../../runs/index.js'
import type { ServiceKeyRoom } from '../../service-keys/index.js'
import type { TestModeRepository } from './test-mode-repository.js'

/** The token of `TellWaiting` among the providers. */
export const TELL_WAITING = Symbol('TellWaiting')

/** A person is told no sooner than this after they asked: what stopped them, an overload of the model, takes that long to pass. */
export const TELL_AFTER_MS = 60 * 60_000

/** How often the waiting are looked at. */
const LOOK_SCHEDULE = { cron: '*/15 * * * *', timeZone: 'UTC' }

/** The most told in one look, so that a test possible for one is not told to more than the service's runs of a day can serve. */
const TOLD_AT_ONCE = 10

/** The most looked at in one look: those who cannot be told yet must not stand in the way of the rest. */
const LOOKED_AT = 200

/**
 * Tells a user who asked, once, that a test is possible: a key of the service has room, the service and the user have runs left. A user who has
 * used all their test runs, or says they live where no test run is made, is not told, and waits no more.
 */
export class TellWaiting {
  constructor(
    private readonly repository: Pick<
      TestModeRepository,
      'waitingSince' | 'stopWaiting' | 'residenceOf' | 'isClosed' | 'forgetAddressesBefore'
    >,
    private readonly runs: Pick<Runs, 'testUsage' | 'testLimits'>,
    private readonly keys: Pick<ServiceKeyRoom, 'hasRoom'>,
    private readonly notifier: Notifier,
    private readonly queue: JobQueue,
    private readonly clock: Clock
  ) {}

  schedule(): Promise<void> {
    return this.queue.schedule(testWaitQueue, TEST_WAIT_TASK.Look, LOOK_SCHEDULE, { task: TEST_WAIT_TASK.Look })
  }

  async look(): Promise<void> {
    // The look comes every few minutes, so that the hash of an address is gone soon after its day (record 0013)
    await this.repository.forgetAddressesBefore(rollingWindowStart(this.clock.now()))
    if (!(await this.keys.hasRoom(API_KEY_PROVIDER.Gemini))) return
    const before = new Date(this.clock.now().getTime() - TELL_AFTER_MS)
    let told = 0
    for (const { userId, askedAt } of await this.repository.waitingSince(before, LOOKED_AT)) {
      if (told >= TOLD_AT_ONCE) return
      const usage = await this.runs.testUsage(userId)
      if (usage.serviceOpensAt !== undefined) return
      const eligible =
        usage.used < (await this.runs.testLimits()).perUser &&
        (await this.repository.residenceOf(userId)) !== false &&
        !(await this.repository.isClosed(userId))
      if (eligible) {
        if (usage.userOpensAt !== undefined) continue
        told += 1
        await this.notifier.tell(userId, {
          kind: NOTIFICATION_KIND.TestPossible,
          key: `${NOTIFICATION_KIND.TestPossible}:${userId}:${String(askedAt.getTime())}`
        })
      }
      await this.repository.stopWaiting(userId)
    }
  }
}
