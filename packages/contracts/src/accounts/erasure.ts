import type { QueueDefinition } from '@quaerentor/kernel/terms'
import { z } from 'zod'

/** The repeated work of erasing accounts (task 12.18). */
export const ERASURE_TASK = { EraseDue: 'erase-due' } as const

export const erasureJobSchema = z.object({ task: z.enum(ERASURE_TASK) })
export type ErasureJob = z.infer<typeof erasureJobSchema>

/**
 * The queue of the erasure of accounts whose time has come. The API consumes it, not a runner: only the API has the sessions' key that opens
 * the kept token, the file storage and the pool's client (record 0004).
 */
export const erasureQueue: QueueDefinition<ErasureJob> = {
  name: 'account-erasure',
  parse: (value) => erasureJobSchema.parse(value)
}
