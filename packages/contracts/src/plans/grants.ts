import { z } from 'zod'

// The free subscription (task 17.6, the product specification's "Payments"): an admin gives a user a plan for nothing, with an end or without, and takes
// it back. It is no subscription at the gateway and counts as no payment.

/** Why a gift ended: its end came, an admin took it back, or another gift took its place. */
export const PLAN_GRANT_END = { Expired: 'expired', TakenBack: 'taken-back', Replaced: 'replaced' } as const

export const planGrantEndSchema = z.enum([PLAN_GRANT_END.Expired, PLAN_GRANT_END.TakenBack, PLAN_GRANT_END.Replaced])

export type PlanGrantEnd = z.infer<typeof planGrantEndSchema>

/** A plan given to a user, in force or ended. */
export const planGrantSchema = z.strictObject({
  id: z.uuid(),
  plan: z.string(),
  startsAt: z.iso.datetime(),
  /** Nothing: it lasts until an admin takes it back. */
  endsAt: z.iso.datetime().nullable(),
  endedAt: z.iso.datetime().nullable(),
  endReason: planGrantEndSchema.nullable()
})

export type PlanGrant = z.infer<typeof planGrantSchema>

/** What an admin sets for a gift: the plan and its end, or none. The end is in the future, which the server checks against its clock. */
export const givePlanGrantSchema = z.strictObject({
  plan: z.string().trim().min(1).max(40),
  endsAt: z.iso.datetime().nullable()
})

export type GivePlanGrant = z.infer<typeof givePlanGrantSchema>

/** A user's plan now, the gift in force (after its end came and before the job ended it, it still shows) and the gifts before it, the newest first. */
export const userPlanGrantsSchema = z.strictObject({
  plan: z.string(),
  inForce: planGrantSchema.nullable(),
  history: z.array(planGrantSchema)
})

export type UserPlanGrants = z.infer<typeof userPlanGrantsSchema>
