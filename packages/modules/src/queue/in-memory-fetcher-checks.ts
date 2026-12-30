import {
  FETCHER_CHECK_OUTCOME,
  type FetcherCheckAsk,
  type FetcherCheckResult,
  type FetcherChecks
} from '@quaerentor/kernel'

type Handler = (ask: FetcherCheckAsk) => Promise<FetcherCheckResult>

/** The checks of the fetching servers within one process: for the tests, and for a process that has no Redis, where no runner serves and a check is `no-runner`. */
export class InMemoryFetcherChecks implements FetcherChecks {
  private handler: Handler | undefined

  ask(ask: FetcherCheckAsk): Promise<FetcherCheckResult> {
    return this.handler === undefined ? Promise.resolve({ outcome: FETCHER_CHECK_OUTCOME.NoRunner }) : this.handler(ask)
  }

  serve(handler: Handler): { stop(): Promise<void> } {
    this.handler = handler
    return {
      stop: () => {
        if (this.handler === handler) this.handler = undefined
        return Promise.resolve()
      }
    }
  }
}
