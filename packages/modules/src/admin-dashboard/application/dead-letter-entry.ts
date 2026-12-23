import type { DeadLetterEntry } from '@quaerentor/contracts'
import type { DeadLetter } from '@quaerentor/kernel'

/** How much of a job's reason of failure the admin area shows. */
const REASON_LENGTH = 500

/** The ids a job names what it was about by; the payload of a job that failed may be anything. */
function namedBy(payload: unknown, key: 'botId' | 'runId'): string | null {
  const value: unknown = typeof payload === 'object' && payload !== null ? Reflect.get(payload, key) : undefined
  return typeof value === 'string' ? value : null
}

/** A failed job of a queue as the dashboard and the page of the queues show it. */
export const deadLetterEntryOf = (queue: string, { id, payload, reason, failedAt }: DeadLetter): DeadLetterEntry => ({
  queue,
  id,
  botId: namedBy(payload, 'botId'),
  runId: namedBy(payload, 'runId'),
  reason: reason.slice(0, REASON_LENGTH),
  failedAt: failedAt?.toISOString() ?? null
})
