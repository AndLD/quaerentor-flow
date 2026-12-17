import { z } from 'zod'

// The sign-up in the admin area (task 13.9): the three switches, the number of accounts they count, and the waiting list with its approvals.

/** How many people of the waiting list a page of the admin area shows; the longest-waiting come first. */
export const ADMIN_WAITING_PAGE_SIZE = 100

/** The largest cap the form takes. */
export const LARGEST_USER_CAP = 1_000_000

/** The admins' three switches of the sign-up (the product's accounts, Signing up). */
export const signUpSwitchesSchema = z.strictObject({
  /** Off closes the form and the waiting list alike. */
  open: z.boolean(),
  /** On sends every new person to the waiting list, whatever the cap. */
  waitingList: z.boolean(),
  /** The most active accounts that open by themselves, 0 or more; none for no cap. */
  cap: z.number().int().nonnegative().max(LARGEST_USER_CAP).nullable()
})

/** The switches with what they count: the active accounts a cap is held against, and the people who wait. */
export const signUpSettingsSchema = z.object({
  switches: signUpSwitchesSchema,
  activeAccounts: z.number().int().nonnegative(),
  waiting: z.number().int().nonnegative()
})

/** A person of the waiting list. */
export const waitingPersonSchema = z.object({
  id: z.uuid(),
  email: z.string().nullable(),
  name: z.string().nullable(),
  /** When they first signed in, which is when they began to wait. */
  waitingSince: z.iso.datetime()
})

export const waitingListSchema = z.object({
  /** The longest-waiting first, at most a page. */
  people: z.array(waitingPersonSchema),
  /** Everyone who waits. */
  total: z.number().int().nonnegative()
})

export type SignUpSwitches = z.infer<typeof signUpSwitchesSchema>
export type SignUpSettings = z.infer<typeof signUpSettingsSchema>
export type WaitingPerson = z.infer<typeof waitingPersonSchema>
export type WaitingList = z.infer<typeof waitingListSchema>
