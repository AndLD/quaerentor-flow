import { describeError, readEnvironment } from '@quaerentor/kernel'
import { createLogger } from '@quaerentor/modules/logging'
import { isFetcherReady, startFetcher } from './create-fetcher.js'
import { fetcherEnvironmentSchema } from './fetcher-environment.js'

// The fetching server of the outside reads (record 0015, 28.4), a process of its own from the same code and the same image as the runner:
//   node apps/runner/dist/fetcher-main.js          serves
//   node apps/runner/dist/fetcher-main.js check    asks the one that runs here, for the health check of its container
// It reads FETCHER_SECRET and its own few settings, and nothing of the store, the queue or the secrets of the service.

async function main(): Promise<void> {
  const environment = readEnvironment(fetcherEnvironmentSchema, process.env)
  if (process.argv[2] === 'check') {
    process.exitCode = (await isFetcherReady(environment)) ? 0 : 1
    return
  }
  const log = createLogger({ service: 'fetcher', level: environment.LOG_LEVEL })
  const server = await startFetcher(environment, log)
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      server.close(() => {
        process.exit(0)
      })
    })
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`The fetching server could not start: ${describeError(error)}\n`)
  process.exitCode = 1
})
