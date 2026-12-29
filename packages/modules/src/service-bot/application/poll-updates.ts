import { offeredLanguages } from '@quaerentor/contracts'
import type { Logger } from '@quaerentor/kernel'
import { incomingOf } from '../domain/incoming.js'
import type { AnswerUpdates } from './answer-updates.js'
import type { BotApi } from './bot-api.js'

/** How long one request waits for an update. */
const WAIT_SECONDS = 30
/** The pause after a request that failed: Telegram unreachable, or another process asking for the same updates. */
const RETRY_MS = 15_000

/**
 * Long polling of the service's bot (record 0013): asks for updates until stopped, answers each, and confirms it by asking for the next. An
 * update that cannot be answered is logged and passed, or it would come back for ever.
 */
export class PollUpdates {
  private offset = 0

  constructor(
    private readonly api: Pick<BotApi, 'updates'>,
    private readonly answers: Pick<AnswerUpdates, 'handle'>,
    private readonly log: Logger,
    private readonly pause: (ms: number, signal: AbortSignal) => Promise<void>,
    /** What the bot sets once as it starts to listen: its description (task 27.1). A failure of it is logged and no reason not to listen. */
    private readonly start: () => Promise<void> = () => Promise.resolve()
  ) {}

  async run(signal: AbortSignal): Promise<void> {
    // Not waited for: a slow Telegram holds back neither the answers nor the shutdown
    this.start().catch((error: unknown) => {
      this.log.warn({ err: error }, "the service's Telegram bot could not set what it says before Start")
    })
    // Asked anew each time: the signal changes while a request waits
    const stopped = (): boolean => signal.aborted
    while (!stopped()) {
      try {
        await this.once(signal)
      } catch (error) {
        if (stopped()) return
        this.log.warn({ err: error }, "the updates of the service's Telegram bot could not be read")
        await this.pause(RETRY_MS, signal)
      }
    }
  }

  /** One request for updates, each answered. */
  async once(signal: AbortSignal): Promise<void> {
    for (const payload of await this.api.updates(this.offset, WAIT_SECONDS, signal)) {
      const { id, said } = incomingOf(payload, offeredLanguages())
      try {
        if (said !== undefined) await this.answers.handle(said)
      } catch (error) {
        this.log.error({ err: error }, "an update of the service's Telegram bot could not be answered")
      }
      if (id !== undefined) this.offset = id + 1
    }
  }
}
