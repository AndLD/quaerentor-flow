import { z } from 'zod'
import { emailKindGroupSchema, emailSwitchGroupSchema } from './email-kinds.js'

// The page Emails of the admin area beyond the log (I-253): the count of the month (`emails.view`) and the kinds with their switches (`emails.manage`).

/** How many emails a sending to every user may reach before the form asks once more. */
export const EMAILS_CONFIRM_ABOVE = 100

/** The number of emails of a month that the admins are warned at, at first. */
export const EMAILS_WARN_AT_DEFAULT = 3000

/** The price of 1,000 emails that the estimate uses at first, in US dollars: what Amazon SES asks by use (the plan of the account). */
export const EMAILS_PRICE_PER_1000_DEFAULT = 0.1

/** The most an admin may set for the price of 1,000 emails, and for the number of the warning. */
export const EMAILS_PRICE_PER_1000_MAX = 1000
export const EMAILS_WARN_AT_MAX = 10_000_000

const countSchema = z.number().int().nonnegative()

/** One kind's numbers in a month: what was given to the provider, and what bounced or was complained of. */
export const emailCountKindSchema = z.object({
  kind: z.string(),
  sent: countSchema,
  bounced: countSchema,
  complained: countSchema
})
export type EmailCountKind = z.infer<typeof emailCountKindSchema>

/** A month of one provider (a change of the provider begins a count of its own), by kind, with the estimate of its cost in US dollars. */
export const emailCountMonthSchema = z.object({
  /** The month, in UTC: `2027-01`. */
  month: z.string().regex(/^\d{4}-\d{2}$/),
  provider: z.string(),
  sent: countSchema,
  bounced: countSchema,
  complained: countSchema,
  estimate: z.number().nonnegative(),
  kinds: z.array(emailCountKindSchema)
})
export type EmailCountMonth = z.infer<typeof emailCountMonthSchema>

/** The count of the emails: this month and the twelve before, the newest first, no person in it. */
export const emailCountSchema = z.object({
  /** The provider of now. */
  provider: z.string(),
  /** False while the service only logs its emails (no sender yet): nothing is counted. */
  emailsSent: z.boolean(),
  /** Whether the codes of the accounts are counted, from SES's events: false while Cognito's own sender sends them, which is free and not in the count. */
  codesCounted: z.boolean(),
  pricePer1000: z.number().nonnegative(),
  warnAt: countSchema,
  months: z.array(emailCountMonthSchema)
})
export type EmailCount = z.infer<typeof emailCountSchema>

/** What an admin sets of the count beside the switches. */
export const emailSettingsSchema = z.object({
  pricePer1000: z.number().nonnegative(),
  warnAt: countSchema,
  codesBySes: z.boolean()
})
export type EmailSettings = z.infer<typeof emailSettingsSchema>

/** A group of the kinds with its switch: none for the group that is always sent. */
export const emailKindGroupStateSchema = z.object({
  group: emailKindGroupSchema,
  enabled: z.boolean().nullable(),
  kinds: z.array(z.string())
})
export type EmailKindGroupState = z.infer<typeof emailKindGroupStateSchema>

/** The kinds of email grouped, with the two switches and the settings of the count: what `emails.manage` reads. */
export const emailKindsSchema = z.object({
  emailsSent: z.boolean(),
  groups: z.array(emailKindGroupStateSchema),
  settings: emailSettingsSchema
})
export type EmailKinds = z.infer<typeof emailKindsSchema>

export const setEmailSwitchSchema = z.strictObject({ enabled: z.boolean() })
export type SetEmailSwitch = z.infer<typeof setEmailSwitchSchema>

export const emailSwitchSchema = z.object({ group: emailSwitchGroupSchema, enabled: z.boolean() })
export type EmailSwitch = z.infer<typeof emailSwitchSchema>

/** The price has at most four decimals, so that it is kept whole (in hundredths of a cent). */
const priceSchema = z
  .number()
  .min(0)
  .max(EMAILS_PRICE_PER_1000_MAX)
  .refine((price) => Math.abs(price * 10_000 - Math.round(price * 10_000)) < 1e-6, {
    error: 'At most four decimals'
  })

/** A change of the settings: what is named is changed, at least one. */
export const setEmailSettingsSchema = z
  .strictObject({
    pricePer1000: priceSchema.optional(),
    warnAt: z.number().int().min(1).max(EMAILS_WARN_AT_MAX).optional(),
    codesBySes: z.boolean().optional()
  })
  .refine((change) => Object.keys(change).length > 0, { error: 'Name at least one setting' })
export type SetEmailSettings = z.infer<typeof setEmailSettingsSchema>

/** What a form of a sending to every user shows beside its box "Also by email" (the notice, the maintenance, a legal version). */
export const emailSendingSchema = z.object({
  /** The box, filled in from the switch of the emails to every user. */
  alsoByEmail: z.boolean(),
  /** The people the sending would reach: every active account, whatever each chose (an upper bound). */
  reach: countSchema,
  /** The emails given to the provider in this month. */
  sentThisMonth: countSchema,
  provider: z.string(),
  /** More emails than this are confirmed once more. */
  confirmAbove: countSchema,
  emailsSent: z.boolean()
})
export type EmailSending = z.infer<typeof emailSendingSchema>
