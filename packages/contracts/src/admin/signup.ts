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

/** The number of people an admin lets in from the waiting list at once: a whole number from 1 (task 13.16). */
export const admitNextSchema = z.strictObject({ count: z.number().int().min(1).max(LARGEST_USER_CAP) })

/** What a number would do, before anything happens: who it lets in, the longest-waiting first, and who it passes over. */
export const admissionPreviewSchema = z.object({
  /** The number the admin typed. */
  requested: z.number().int().positive(),
  /** How many it would let in: the number, or all who can be let in when the number is above them. */
  letIn: z.number().int().nonnegative(),
  /** Whether the number is above those who can be let in, so that it lets in all of them. */
  everyone: z.boolean(),
  /** The people who wait and are passed over, because the identity provider has no proof of their email. */
  passedOver: z.number().int().nonnegative(),
  /** The first of those it lets in, at most a page, the longest-waiting first. */
  people: z.array(waitingPersonSchema)
})

/** A group let in by a number: when, how many, and how many of them got a first post and went on to real work (the marks of task 21.5). */
export const waitlistGroupSchema = z.object({
  id: z.uuid(),
  admittedAt: z.iso.datetime(),
  /** The number the admin typed. */
  requested: z.number().int().positive(),
  /** How many were let in. */
  size: z.number().int().positive(),
  /** Of the group, those who saw the post of their first test run. */
  firstPost: z.number().int().nonnegative(),
  /** Of the group, those who chose to prepare their bot for real work. */
  realWork: z.number().int().nonnegative()
})

export const waitlistGroupsSchema = z.object({ groups: z.array(waitlistGroupSchema) })

/** A person an approval did not let in, and so stays on the list. */
export const admissionFailureSchema = z.object({ id: z.uuid(), email: z.string().nullable() })

/** What a number did: how many were let in, who could not be, how many another admin had let in already, and the lists as they are now. */
export const admissionResultSchema = z.object({
  admitted: z.number().int().nonnegative(),
  /** Those whose approval failed; they stay on the list. */
  failed: z.array(admissionFailureSchema),
  /** Those another admin let in between the choice and the approval. */
  taken: z.number().int().nonnegative(),
  waiting: waitingListSchema,
  groups: z.array(waitlistGroupSchema)
})

export type AdmitNext = z.infer<typeof admitNextSchema>
export type AdmissionPreview = z.infer<typeof admissionPreviewSchema>
export type WaitlistGroup = z.infer<typeof waitlistGroupSchema>
export type WaitlistGroups = z.infer<typeof waitlistGroupsSchema>
export type AdmissionFailure = z.infer<typeof admissionFailureSchema>
export type AdmissionResult = z.infer<typeof admissionResultSchema>
