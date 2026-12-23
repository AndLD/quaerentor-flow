import { z } from 'zod'

// What an admin does to a user's security and to the deletions that wait (task 13.11): sign out everywhere, reset the multi-factor sign-in, and
// the pending deletions to erase now or cancel.

/** What the sign-out everywhere answers: every session of the user is over. */
export const userSignedOutSchema = z.object({ signedOut: z.literal(true) })

/** What the reset of the multi-factor sign-in answers: the pool asks no code of the authenticator app of the user from now on. */
export const authenticatorResetSchema = z.object({ reset: z.literal(true) })

/** A deletion that waits for its time, with the user who asked for it. */
export const pendingDeletionSchema = z.object({
  userId: z.uuid(),
  email: z.string().nullable(),
  name: z.string().nullable(),
  requestedAt: z.iso.datetime(),
  /** When the data is erased unless an admin acts first. */
  eraseAt: z.iso.datetime(),
  /** Whether the user holds a role of the admin area: such an account is not erased before its roles are taken. */
  admin: z.boolean()
})

/** The deletions that wait, the earliest erasure first. */
export const pendingDeletionListSchema = z.object({ deletions: z.array(pendingDeletionSchema) })

/** The erasure of an account was done now, and not at its time. */
export const deletionErasedSchema = z.object({ erased: z.literal(true) })

/** The deletion was cancelled: the account works again, its bots stay paused. */
export const deletionCancelledSchema = z.object({ cancelled: z.literal(true) })

export type PendingDeletion = z.infer<typeof pendingDeletionSchema>
export type PendingDeletionList = z.infer<typeof pendingDeletionListSchema>
export type UserSignedOut = z.infer<typeof userSignedOutSchema>
export type AuthenticatorReset = z.infer<typeof authenticatorResetSchema>
export type DeletionErased = z.infer<typeof deletionErasedSchema>
export type DeletionCancelled = z.infer<typeof deletionCancelledSchema>
