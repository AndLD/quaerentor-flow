import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { setupReminderQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { REMIND_SETUP, type RemindSetup } from '../application/remind-setup.js'

/** The runner's look at who stopped half way in the setup, on its schedule; none where the runner has no token of the service's bot. */
@Injectable()
export class RemindersConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(REMIND_SETUP) private readonly reminders: RemindSetup | null
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.reminders === null) return
    const reminders = this.reminders
    await reminders.schedule()
    await this.queue.consume(setupReminderQueue, () => reminders.look())
  }
}
