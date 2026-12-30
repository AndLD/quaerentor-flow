import { readFileSync } from 'node:fs'
import { request as httpRequest, type Server } from 'node:http'
import { request as httpsRequest } from 'node:https'
import type { z } from 'zod'
import type { Logger } from '@quaerentor/kernel'
import { FetcherServer, HttpsGuardedFetcher } from '@quaerentor/modules/fetcher'
import type { fetcherEnvironmentSchema } from './fetcher-environment.js'

export type FetcherEnvironment = z.infer<typeof fetcherEnvironmentSchema>

const READY_PATH = '/v1/ready'

/** Starts the fetching server of the environment, listening: the one process of its own that fetches for the main server (28.4). */
export function startFetcher(environment: FetcherEnvironment, log: Logger): Promise<Server> {
  const tls =
    environment.FETCHER_TLS_CERT_FILE === undefined || environment.FETCHER_TLS_KEY_FILE === undefined
      ? undefined
      : {
          cert: readFileSync(environment.FETCHER_TLS_CERT_FILE, 'utf8'),
          key: readFileSync(environment.FETCHER_TLS_KEY_FILE, 'utf8')
        }
  const server = new FetcherServer({
    secret: environment.FETCHER_SECRET,
    guarded: new HttpsGuardedFetcher(),
    log,
    maxAtOnce: environment.FETCHER_MAX_AT_ONCE,
    ...(tls !== undefined && { tls })
  }).create()
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(environment.FETCHER_PORT, environment.FETCHER_HOST, () => {
      log.info(
        { port: environment.FETCHER_PORT, tls: tls !== undefined, maxAtOnce: environment.FETCHER_MAX_AT_ONCE },
        'The fetching server is listening'
      )
      resolve(server)
    })
  })
}

/**
 * The health check of the container: the server asked from inside, with its own secret. A certificate that is its own is not checked, since the address
 * is the container's loopback and the question is whether the process answers.
 */
export function isFetcherReady(environment: FetcherEnvironment): Promise<boolean> {
  const tls = environment.FETCHER_TLS_CERT_FILE !== undefined
  const send = tls ? httpsRequest : httpRequest
  return new Promise((resolve) => {
    const outgoing = send(
      {
        host: '127.0.0.1',
        port: environment.FETCHER_PORT,
        path: READY_PATH,
        headers: { authorization: `Bearer ${environment.FETCHER_SECRET}` },
        timeout: 4000,
        ...(tls && { rejectUnauthorized: false })
      },
      (response) => {
        response.resume()
        resolve(response.statusCode === 200)
      }
    )
    outgoing.on('error', () => {
      resolve(false)
    })
    outgoing.on('timeout', () => {
      outgoing.destroy()
      resolve(false)
    })
    outgoing.end()
  })
}
