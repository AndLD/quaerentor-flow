import { Inject, Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common'
import type { WatchConnections } from '../application/watch-connections.js'

/** The token of the runner's watch: null where this runner does not poll the users' bots. */
export const CONNECTION_WATCH = Symbol('WatchConnections')

/** Serves the waits for channels with the runner and ends with it. */
@Injectable()
export class ConnectionsWatcher implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly stop = new AbortController()
  private done: Promise<void> = Promise.resolve()

  constructor(@Inject(CONNECTION_WATCH) private readonly watch: WatchConnections | null) {}

  onApplicationBootstrap(): void {
    if (this.watch !== null) this.done = this.watch.run(this.stop.signal)
  }

  async onApplicationShutdown(): Promise<void> {
    this.stop.abort()
    await this.done
  }
}
