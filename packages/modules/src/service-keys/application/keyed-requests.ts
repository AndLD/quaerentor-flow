/** Sends a request of a test run with a key of the service in place of the one it was given; `fetch` as the providers' adapters call it. */
export type KeyedRequests = (url: string, init: RequestInit) => Promise<Response>
