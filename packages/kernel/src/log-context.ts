import { AsyncLocalStorage } from 'node:async_hooks'

/** The ids every log line of a piece of work carries; the correlation id follows a request into the jobs it sends. */
export interface LogContext {
  readonly correlationId?: string
  readonly runId?: string
  readonly botId?: string
  readonly userId?: string
}

const storage = new AsyncLocalStorage<LogContext>()

/** Runs `work` with these ids added to those of the work around it. */
export function runInContext<Value>(context: LogContext, work: () => Value): Value {
  return storage.run({ ...storage.getStore(), ...context }, work)
}

export const currentContext = (): LogContext => storage.getStore() ?? {}
