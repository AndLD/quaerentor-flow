import { z } from 'zod'
import { LONGEST_PASSWORD } from './password.js'

// The deletion of an account (task 12.18): asked, kept for 30 days, and erased then unless the person keeps the account.

/** How long an account is kept after its deletion is asked, days: the person signs in and cancels until then. */
export const ERASURE_DELAY_DAYS = 30

/** The request of a deletion: an account with a password gives it, one made with Google has none. */
export const requestDeletionSchema = z.strictObject({ password: z.string().min(1).max(LONGEST_PASSWORD).optional() })

/** What a request of a deletion answers: the time the data is erased at. */
export const accountDeletionSchema = z.object({ eraseAt: z.iso.datetime() })

export type RequestDeletion = z.infer<typeof requestDeletionSchema>
export type AccountDeletion = z.infer<typeof accountDeletionSchema>
