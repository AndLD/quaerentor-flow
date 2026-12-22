import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common'
import type { JobQueue } from '@quaerentor/kernel'
import { JOB_QUEUE } from '../../nest/index.js'
import { TELL_IN_CHAT, type TellInChat } from '../application/tell-in-chat.js'

/** The runner's consumer of the notices for private chats, where the runner has the token of the service's bot. */
@Injectable()
export class ChatNoticesConsumer implements OnApplicationBootstrap {
  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(TELL_IN_CHAT) private readonly tell: TellInChat | null
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.tell?.consume(this.queue)
  }
}
