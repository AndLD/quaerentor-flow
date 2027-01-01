// What the admin area and the runners say to each other about the fetching servers (record 0015, task 28.10). The API holds no key that opens a server's
// secret, so it never asks a server itself: it hands the check to a runner and reads the result, and it reads from Redis what the runners record.

/** What a check of a fetching server came to. */
export const FETCHER_CHECK_OUTCOME = {
  /** The server answered, knew the secret, and its certificate is the one that it proved at its first check. */
  Ok: 'ok',
  /** No connection, or none in time. */
  NoAnswer: 'no-answer',
  /** It answered, but did not accept the secret. */
  WrongSecret: 'wrong-secret',
  /** It answered, but it is no fetching server. */
  NotFetcher: 'not-fetcher',
  /** Its certificate is not the one pinned: another certificate than the one it proved with the secret. */
  CertificateChanged: 'certificate-changed',
  /** It could not prove its certificate with the secret, so none is trusted. */
  CertificateUnproven: 'certificate-unproven',
  /** The connection reached the machine itself or a service of the main server, whatever the name of the server says (I-247). */
  AddressRefused: 'address-refused',
  /** No runner took the check in time: nothing was asked of the server. */
  NoRunner: 'no-runner'
} as const
export type FetcherCheckOutcome = (typeof FETCHER_CHECK_OUTCOME)[keyof typeof FETCHER_CHECK_OUTCOME]

export interface FetcherCheckAsk {
  /** The server of the list. */
  readonly name: string
  /** The server's certificate is not the pinned one: pin the one that it proves now (an admin has seen it change, and knows why). */
  readonly trustNewCertificate: boolean
}

export interface FetcherCheckResult {
  readonly outcome: FetcherCheckOutcome
  /** What the server said, for the one who reads it: never a secret and never an address with a query. */
  readonly detail?: string
  /** The certificate of the server is pinned now. */
  readonly pinned?: boolean
}

/** The checks of the fetching servers, handed from the API to a runner (the one that holds the key pair of the secrets). */
export interface FetcherChecks {
  /** Asks a runner to check a server and waits for its answer, up to `waitMs`; `no-runner` when none took it in time. */
  ask(ask: FetcherCheckAsk, waitMs: number): Promise<FetcherCheckResult>
  /** A runner serves the checks until `stop` is called. The handler never throws. */
  serve(handler: (ask: FetcherCheckAsk) => Promise<FetcherCheckResult>): { stop(): Promise<void> }
}

/**
 * How many requests each fetching server has sent and not finished, tries between them included, over all the processes that ask it: the page of the admins
 * says how many a paused server has left, and takes a server away only when none is (28.10). A process reports its own number; the API sums them.
 */
export interface FetcherLoad {
  /** This process has `open` requests sent to the server and not finished. Never fails nor waits. */
  record(name: string, open: number): void
  /** The sum for each server of those that have some. */
  all(): Promise<ReadonlyMap<string, number>>
}
