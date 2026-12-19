import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { erasureQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { ACCOUNT_ERASURE, type AccountErasure } from '../application/account-erasure.js'

/** The API's consumer of the `account-erasure` queue: its hourly job erases the accounts that are due (record 0004). */
@Injectable()
export class AccountErasureConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(ACCOUNT_ERASURE) private readonly erasure: AccountErasure
  ) {}

  onApplicationBootstrap(): Promise<void> {
    return this.queue.consume(erasureQueue, () => this.erasure.eraseDue())
  }
}
