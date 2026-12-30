import { logLevelSchema, portSchema } from '@quaerentor/kernel'
import { z } from 'zod'

/**
 * The environment of the fetching server (record 0015, 28.4): the secret and where to listen, and nothing of the service. It has no store, no queue and no key
 * pair of the secrets, so none of their addresses is read, and none is needed to start it.
 */
export const fetcherEnvironmentSchema = z
  .object({
    /** The secret that the main server proves itself with: long and random, made by the command that adds the server to the list. */
    FETCHER_SECRET: z.string().min(32),
    FETCHER_PORT: portSchema.default(3003),
    /** The address it listens on: every one in its container, whose network is private; a machine of its own sets the address of the network that the main server reaches. */
    FETCHER_HOST: z.string().min(1).default('0.0.0.0'),
    /** The most steps on their way at once; above it the main server is told that this one is full and asks another. */
    FETCHER_MAX_AT_ONCE: z.coerce.number().int().min(1).max(200).default(20),
    /** The files of its certificate and key, both or none: a server on another VM than the main one speaks TLS. */
    FETCHER_TLS_CERT_FILE: z.string().min(1).optional(),
    FETCHER_TLS_KEY_FILE: z.string().min(1).optional(),
    LOG_LEVEL: logLevelSchema
  })
  .refine(
    (environment) =>
      (environment.FETCHER_TLS_CERT_FILE === undefined) === (environment.FETCHER_TLS_KEY_FILE === undefined),
    {
      error: 'FETCHER_TLS_CERT_FILE and FETCHER_TLS_KEY_FILE are given together or not at all',
      path: ['FETCHER_TLS_CERT_FILE']
    }
  )
