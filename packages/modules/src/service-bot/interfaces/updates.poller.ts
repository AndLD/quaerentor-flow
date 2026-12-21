import { Inject, Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common'
import type { PollUpdates } from '../application/poll-updates.js'

/** The token of the runner's poller: null where this runner does not poll. */
export const UPDATES = Symbol('PollUpdates')

/** Starts the long polling with the runner and ends it with it. */
@Injectable()
export class UpdatesPoller implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly stop = new AbortController()
  private done: Promise<void> = Promise.resolve()

  constructor(@Inject(UPDATES) private readonly updates: PollUpdates | null) {}

  onApplicationBootstrap(): void {
    if (this.updates !== null) this.done = this.updates.run(this.stop.signal)
  }

  async onApplicationShutdown(): Promise<void> {
    this.stop.abort()
    await this.done
  }
}
