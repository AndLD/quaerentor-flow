import { currentContext, secretCleaner, type CleanSecrets, type Logger, type LogLevel } from '@quaerentor/kernel'
import { pino, type DestinationStream } from 'pino'
import { serializeError } from './serialize-error.js'

/** The keys whose values are never written, at any of the first three levels. */
const SECRET_KEYS = ['token', 'apiKey', 'key', 'url', 'uri', 'password', 'authorization', 'cookie', 'secret', 'secrets']
const REDACTED_PATHS = SECRET_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`])

export interface LoggerOptions {
  /** The deployable that writes the lines. */
  readonly service: string
  readonly level: LogLevel
  /** Standard output when not given. */
  readonly destination?: DestinationStream
  readonly clean?: CleanSecrets
}

/**
 * The logger of a process (pino): JSON lines with the ids of the current context, every finished line cleaned of secrets, so no caller has
 * to remember either.
 */
export function createLogger({ service, level, destination, clean = secretCleaner() }: LoggerOptions): Logger {
  const options = {
    level,
    base: { service },
    mixin: () => ({ ...currentContext() }),
    redact: { paths: REDACTED_PATHS },
    serializers: { err: serializeError },
    hooks: { streamWrite: clean }
  }
  return destination ? pino(options, destination) : pino(options)
}
