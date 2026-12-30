import type { FetcherLoad } from '@quaerentor/kernel'

/** The requests that the fetching servers have not finished, in the memory of one process: for the tests and for a process with no Redis. */
export class InMemoryFetcherLoad implements FetcherLoad {
  private readonly open = new Map<string, number>()

  record(name: string, open: number): void {
    if (open > 0) this.open.set(name, open)
    else this.open.delete(name)
  }

  all(): Promise<ReadonlyMap<string, number>> {
    return Promise.resolve(new Map(this.open))
  }
}
