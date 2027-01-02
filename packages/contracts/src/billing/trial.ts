import { z } from 'zod'

// The trial (task 17.4, billing): a week of Pro with no card, run by the service, once for each account, and only where buying is open for the person.

/** The length of the trial that an admin may set, in days; the service starts with a week (Q30). */
export const TRIAL_DAYS = { default: 7, min: 1, max: 90 } as const

/** The plan the trial gives. */
export const TRIAL_PLAN = 'pro'

/** The days before the end of a trial on which the user is told by email (and on its last day, `0`). */
export const TRIAL_NOTICE_DAYS = [3, 0] as const

/**
 * Where a person stands with the trial, in the service's words:
 * - `closed`: buying is not open for the person yet, so no trial can begin; the pages say that it comes with the opening;
 * - `available`: it may be started by a press;
 * - `running`: it goes on until `endsAt`;
 * - `used`: it was had and it ended; an account has one;
 * - `covered`: the person holds the plan of the trial or a bigger one already, so the trial would give nothing.
 */
export const TRIAL_STATE = {
  Closed: 'closed',
  Available: 'available',
  Running: 'running',
  Used: 'used',
  Covered: 'covered'
} as const

export const trialStateSchema = z.enum([
  TRIAL_STATE.Closed,
  TRIAL_STATE.Available,
  TRIAL_STATE.Running,
  TRIAL_STATE.Used,
  TRIAL_STATE.Covered
])

export type TrialState = z.infer<typeof trialStateSchema>

/** The trial of the signed-in user: its state, how long it lasts, and when a running one ends. */
export const myTrialSchema = z.strictObject({
  state: trialStateSchema,
  days: z.number().int().min(TRIAL_DAYS.min).max(TRIAL_DAYS.max),
  endsAt: z.iso.datetime().nullable()
})

export type MyTrial = z.infer<typeof myTrialSchema>

/** What an admin sets of the trial: its length in days. */
export const setTrialSchema = z.strictObject({
  days: z.number().int().min(TRIAL_DAYS.min).max(TRIAL_DAYS.max)
})

export type SetTrial = z.infer<typeof setTrialSchema>

/** The trial's setting as the admin area shows it: the days, and who changed it last and when (nothing before the first change). */
export const adminTrialSchema = z.strictObject({
  days: z.number().int().min(TRIAL_DAYS.min).max(TRIAL_DAYS.max),
  changedAt: z.iso.datetime().nullable(),
  changedBy: z.strictObject({ id: z.uuid(), email: z.string().nullable() }).nullable()
})

export type AdminTrial = z.infer<typeof adminTrialSchema>
