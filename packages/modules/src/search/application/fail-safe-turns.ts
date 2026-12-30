import type { Logger } from '@quaerentor/kernel'
import type { TurnAnswer, TurnAsk, Turns, TurnTicket } from '@quaerentor/kernel'

/** How long the door keeps to the turns of its own process after the shared ones failed, before it asks them again. */
export const SHARED_TURNS_RETRY_MS = 5000

/**
 * The turns that every process shares, and the turns of this process alone for the time that the shared ones are away (Redis down or slow).
 * A request is never lost for it: the limits then hold within one process and not between processes, and the lines of the two do not meet, so
 * a request may go a little early when the shared turns come back. What a ticket left in the shared turns holds back is forgotten by their own
 * time: its place in the line after 10 seconds, its place among the requests on their way after a minute. One line in the log says that they are away, and one that they are back.
 */
export class FailSafeTurns implements Turns {
  private awayUntil = 0
  private away = false

  constructor(
    private readonly shared: Turns,
    private readonly own: Turns,
    private readonly log: Logger,
    private readonly now: () => number = Date.now
  ) {}

  async take(ask: TurnAsk): Promise<TurnAnswer> {
    if (this.now() >= this.awayUntil) {
      try {
        const answer = await this.shared.take(ask)
        if (this.away) {
          this.away = false
          this.log.info({}, 'The turns of the outside sources are shared again')
        }
        return answer
      } catch (error) {
        this.awayUntil = this.now() + SHARED_TURNS_RETRY_MS
        if (!this.away) {
          this.away = true
          this.log.warn({ err: error }, 'The turns of the outside sources are not shared: this process keeps its own')
        }
      }
    }
    // The shared ask may have taken its time before it failed: the turn of this process is granted at the time it is
    return this.own.take({ ...ask, now: this.now() })
  }

  async release(ticket: TurnTicket, address: string): Promise<void> {
    await this.own.release(ticket, address)
    await this.sharedAlone(() => this.shared.release(ticket, address))
  }

  async leave(ticket: TurnTicket): Promise<void> {
    await this.own.leave(ticket)
    await this.sharedAlone(() => this.shared.leave(ticket))
  }

  /** A refusal's pause is kept in both: the shared turns are asked first, so that every process knows, and this process's own always. */
  async pause(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, untilMs: number): Promise<void> {
    await this.own.pause(ticket, address, untilMs)
    await this.sharedAlone(() => this.shared.pause(ticket, address, untilMs))
  }

  async pausedUntil(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, now: number): Promise<number> {
    const own = await this.own.pausedUntil(ticket, address, now)
    if (this.now() < this.awayUntil) return own
    try {
      return Math.max(own, await this.shared.pausedUntil(ticket, address, now))
    } catch {
      this.awayUntil = this.now() + SHARED_TURNS_RETRY_MS
      return own
    }
  }

  /** Releasing and leaving are best effort on the shared turns: what is left there is forgotten by its own time. */
  private async sharedAlone(action: () => Promise<void>): Promise<void> {
    if (this.now() < this.awayUntil) return
    try {
      await action()
    } catch {
      this.awayUntil = this.now() + SHARED_TURNS_RETRY_MS
    }
  }
}
