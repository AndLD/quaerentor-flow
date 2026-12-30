import type { FetcherState, FetcherStates } from '@quaerentor/kernel'

/** The state of the fetching servers in the memory of one process: for the tests and for a process with no Redis. */
export class InMemoryFetcherStates implements FetcherStates {
  private readonly states = new Map<string, FetcherState>()

  constructor(private readonly now: () => number = Date.now) {}

  record(name: string, answers: boolean): void {
    const at = this.now()
    const before = this.states.get(name)
    this.states.set(name, { answers, since: before?.answers === answers ? before.since : at, at })
  }

  all(): Promise<ReadonlyMap<string, FetcherState>> {
    return Promise.resolve(new Map(this.states))
  }
}
