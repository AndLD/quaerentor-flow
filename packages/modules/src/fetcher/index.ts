// What the fetching server needs of the service and nothing more (record 0015, 28.4): its server, the guard of addresses it fetches under, and the client that
// asks it. A dependency rule keeps the database, the queue and the secrets out of what the process of the fetching server imports.
export { FetcherServer, type FetcherServerOptions } from '../search/infrastructure/outside/fetcher-server.js'
export { HttpsGuardedFetcher } from '../search/infrastructure/data-requests/https-guarded-fetcher.js'
export { RemoteGuardedFetcher } from '../search/infrastructure/outside/remote-guarded-fetcher.js'
