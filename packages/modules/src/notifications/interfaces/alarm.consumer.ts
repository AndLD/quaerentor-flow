import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import { alarmQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { ALARM_CHANNEL, type AlarmChannel } from '../application/alarm-channel.js'

/** The API's consumer of the alarm chat's messages: the queue tries again those that failed for a passing reason. */
@Injectable()
export class AlarmConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(ALARM_CHANNEL) private readonly channel: AlarmChannel
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.consume(alarmQueue, ({ payload }) => this.channel.send(payload.text, payload.path))
  }
}
