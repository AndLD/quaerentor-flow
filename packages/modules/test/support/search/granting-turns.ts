import type { Turns, TurnAnswer, TurnAsk, TurnTicket } from '@quaerentor/kernel'

/** A turn that was granted, with the moment its ask was made. */
export interface Grant {
  readonly address: string
  readonly at: number
  /** The place of the ask among all the asks made, from 0: the first asks are the ones that were granted at once. */
  readonly ask: number
}

/**
 * Keeps the moment of each ask that was granted, as the door took it before it asked: the turns keep a pause from this moment, so that the asks of two grants are
 * apart by the pause at least. The moments at which the transports were started are later, each by the time that the answer took to come back, which a
 * loaded machine makes long and unlike from one request to the next (a pause of 100 ms was measured as 94 between two starts).
 */
export class GrantingTurns implements Turns {
  /** How many asks for a turn were made, the granted and the others. */
  asks = 0

  constructor(
    private readonly turns: Turns,
    private readonly granted: Grant[]
  ) {}

  async take(ask: TurnAsk): Promise<TurnAnswer> {
    const place = this.asks
    this.asks += 1
    const answer = await this.turns.take(ask)
    if (answer.granted) this.granted.push({ address: answer.address, at: ask.now, ask: place })
    return answer
  }

  release(ticket: TurnTicket, address: string): Promise<void> {
    return this.turns.release(ticket, address)
  }

  leave(ticket: TurnTicket): Promise<void> {
    return this.turns.leave(ticket)
  }

  pause(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, untilMs: number): Promise<void> {
    return this.turns.pause(ticket, address, untilMs)
  }

  pausedUntil(ticket: Pick<TurnTicket, 'source' | 'key'>, address: string, now: number): Promise<number> {
    return this.turns.pausedUntil(ticket, address, now)
  }
}
