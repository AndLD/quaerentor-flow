import { OUTSIDE_COUNTER, type OutsideCounts } from '@quaerentor/kernel'
import type { OutsideEvent, OutsideObserver } from './outside-door.js'

/** The name under which what a fetching server did is counted: no host or source has an `@` in its name, so it never mixes with them nor is listed among them. */
export const serverCounted = (server: string): string => `@${server}`

/** Counts what comes of each request of the door for the page of the admins (28.5): requests, refusals, tries made again, failures and feeds with no items. */
export class CountingObserver implements OutsideObserver {
  constructor(private readonly counts: OutsideCounts) {}

  leftOut(source: string): void {
    this.counts.add(source, OUTSIDE_COUNTER.LeftOut)
  }

  observe(event: OutsideEvent): void {
    this.count(event.source, event)
    // The same counts for the server that fetched it, under its name behind a mark that no host has (28.10)
    if (event.server !== undefined) this.count(serverCounted(event.server), event)
  }

  private count(source: string, event: OutsideEvent): void {
    this.counts.add(source, OUTSIDE_COUNTER.Requests)
    if (event.refusals !== undefined) this.counts.add(source, OUTSIDE_COUNTER.Refused, event.refusals)
    if (event.tries !== undefined) this.counts.add(source, OUTSIDE_COUNTER.TriedAgain, event.tries - 1)
    if (event.empty === true) this.counts.add(source, OUTSIDE_COUNTER.Empty)
    if (event.outcome === 'no-turn') this.counts.add(source, OUTSIDE_COUNTER.NoTurn)
    else if (event.outcome !== 'answered') this.counts.add(source, OUTSIDE_COUNTER.Failed)
  }
}
