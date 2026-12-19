import { z } from 'zod'
import { DEFAULT_RUNNER_GROUP } from './job-queue.js'

export const LOG_LEVEL = {
  Fatal: 'fatal',
  Error: 'error',
  Warn: 'warn',
  Info: 'info',
  Debug: 'debug',
  Trace: 'trace',
  Silent: 'silent'
} as const

export type LogLevel = (typeof LOG_LEVEL)[keyof typeof LOG_LEVEL]

export const logLevelSchema = z.enum(LOG_LEVEL).default(LOG_LEVEL.Info)

export const portSchema = z.coerce.number().int().min(0).max(65535)

/** The name of a runner group: it prefixes the names of the group's queues, so it holds no `.` or `:` (record 0002). */
export const runnerGroupSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,31}$/, 'lower-case letters, digits and hyphens, at most 32')
  .default(DEFAULT_RUNNER_GROUP)

export class ConfigurationError extends Error {
  constructor(problems: readonly string[]) {
    super(`The environment is not valid: ${problems.join('; ')}`)
    this.name = 'ConfigurationError'
  }
}

/**
 * The values a process needs, checked at its start; an empty value counts as missing. The error names each variable, never its value,
 * which may be a secret.
 */
export function readEnvironment<Schema extends z.ZodType>(
  schema: Schema,
  environment: Readonly<Record<string, string | undefined>>
): z.infer<Schema> {
  const present = Object.fromEntries(Object.entries(environment).filter(([, value]) => value !== ''))
  const result = schema.safeParse(present)
  if (!result.success) {
    throw new ConfigurationError(result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`))
  }
  return result.data
}
