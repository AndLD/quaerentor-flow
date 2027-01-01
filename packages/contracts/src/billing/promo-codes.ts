import { z } from 'zod'
import { MOST_PRICE_CENTS, planPeriodSchema } from '../plans/prices.js'

// The promo codes (task 17.5, billing "Promo codes"): a discount or free months that an admin makes in the service, a user enters before the
// checkout, and the payment gateway takes as a discount of that one checkout. The gateway's own names never appear here.

/** What a code gives: a percent off, an amount off in cents, or free months. */
export const PROMO_KIND = { Percent: 'percent', Amount: 'amount', Months: 'months' } as const

export const promoKindSchema = z.enum([PROMO_KIND.Percent, PROMO_KIND.Amount, PROMO_KIND.Months])

export type PromoKind = z.infer<typeof promoKindSchema>

/** Which payments a code applies to: the first one, a number of them, or every one. Free months give their own span (`MOST_FREE_MONTHS`). */
export const PROMO_SPAN = { First: 'first', Payments: 'payments', Forever: 'forever' } as const

export const promoSpanSchema = z.enum([PROMO_SPAN.First, PROMO_SPAN.Payments, PROMO_SPAN.Forever])

export type PromoSpan = z.infer<typeof promoSpanSchema>

/** The most free months one code gives. */
export const MOST_FREE_MONTHS = 24

/** The most payments a code with a number of payments applies to. */
export const MOST_PROMO_PAYMENTS = 36

/** The shortest and the longest code, as typed: letters, digits, a hyphen and an underscore, in any case (they are kept in capitals). */
export const SHORTEST_PROMO_CODE = 3
export const LONGEST_PROMO_CODE = 32

/** The longest note an admin keeps with a code. */
export const MOST_PROMO_NOTE = 200

/** What a code may be made of: a capital letter or a digit first, then also a hyphen and an underscore. */
export const PROMO_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]*$/

/** A code as a person typed it, turned into the form it is kept in: trimmed and in capitals; what does not fit the pattern is the same as an unknown code. */
export const promoCodeInputSchema = z.string().trim().min(1).max(64)

/** A code as an admin makes it: the same form, with its length held. */
const newPromoCodeSchema = z
  .string()
  .trim()
  .transform((text) => text.toUpperCase())
  .pipe(
    z
      .string()
      .min(SHORTEST_PROMO_CODE)
      .max(LONGEST_PROMO_CODE)
      .regex(PROMO_CODE_PATTERN, 'letters, digits, a hyphen and an underscore only')
  )

const expiresSchema = z.iso.datetime().nullable()
const maxUsesSchema = z.number().int().min(1).max(1_000_000).nullable()
const noteSchema = z.string().trim().max(MOST_PROMO_NOTE)

/**
 * A code as an admin makes it. The value is a percent (1 to 100), cents off (1 to the most a price may be) or months (1 to `MOST_FREE_MONTHS`); the
 * span says how many payments it applies to, and a number of payments is given exactly for the span `payments`. Free months have no span of their own
 * to choose: they are the first payments, as many as the months, and a yearly plan's first year is cut by that share of it.
 */
export const createPromoCodeSchema = z
  .strictObject({
    code: newPromoCodeSchema,
    kind: promoKindSchema,
    value: z.number().int().min(1),
    span: promoSpanSchema,
    payments: z.number().int().min(2).max(MOST_PROMO_PAYMENTS).nullable(),
    expiresAt: expiresSchema,
    maxUses: maxUsesSchema,
    note: noteSchema.default('')
  })
  .superRefine((code, context) => {
    const limit =
      code.kind === PROMO_KIND.Percent ? 100 : code.kind === PROMO_KIND.Amount ? MOST_PRICE_CENTS : MOST_FREE_MONTHS
    if (code.value > limit)
      context.addIssue({ code: 'custom', path: ['value'], message: `must be at most ${String(limit)}` })
    if (code.kind === PROMO_KIND.Amount && code.value < 1) {
      context.addIssue({ code: 'custom', path: ['value'], message: 'must be at least 1 cent' })
    }
    if ((code.span === PROMO_SPAN.Payments) !== (code.payments !== null)) {
      context.addIssue({
        code: 'custom',
        path: ['payments'],
        message: 'a number of payments is given when, and only when, the code applies to a number of payments'
      })
    }
    if (code.kind === PROMO_KIND.Months && code.span !== PROMO_SPAN.First) {
      context.addIssue({
        code: 'custom',
        path: ['span'],
        message: 'free months are the first payments: choose the first'
      })
    }
  })

export type CreatePromoCode = z.infer<typeof createPromoCodeSchema>

/** What an admin may change of a code that exists: whether it works, when it ends, how many uses it has, and its note. Its discount never changes. */
export const changePromoCodeSchema = z
  .strictObject({
    active: z.boolean().optional(),
    expiresAt: expiresSchema.optional(),
    maxUses: maxUsesSchema.optional(),
    note: noteSchema.optional()
  })
  .refine((change) => Object.values(change).some((value) => value !== undefined), { error: 'say what to change' })

export type ChangePromoCode = z.infer<typeof changePromoCodeSchema>

/** The states of a code as the admin area tells them, in the order they are decided. */
export const PROMO_STATE = {
  Active: 'active',
  Disabled: 'disabled',
  Expired: 'expired',
  UsedUp: 'used_up'
} as const

export const promoStateSchema = z.enum([
  PROMO_STATE.Active,
  PROMO_STATE.Disabled,
  PROMO_STATE.Expired,
  PROMO_STATE.UsedUp
])

export type PromoState = z.infer<typeof promoStateSchema>

/** A code as the admin area shows it: its rule, its state, and how many times payments have used it. */
export const adminPromoCodeSchema = z.strictObject({
  id: z.uuid(),
  code: z.string(),
  kind: promoKindSchema,
  value: z.number().int(),
  span: promoSpanSchema,
  payments: z.number().int().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  maxUses: z.number().int().nullable(),
  active: z.boolean(),
  state: promoStateSchema,
  /** Payments that used it, the test ones and the live ones together (each use keeps its mode, so the test ones can be left out later). */
  uses: z.number().int(),
  /** Checkouts that hold one of its uses and are not paid yet. */
  reserved: z.number().int(),
  note: z.string(),
  createdAt: z.iso.datetime(),
  createdBy: z.strictObject({ id: z.uuid(), email: z.string().nullable() }).nullable()
})

export type AdminPromoCode = z.infer<typeof adminPromoCodeSchema>

export const adminPromoCodesSchema = z.strictObject({ codes: z.array(adminPromoCodeSchema) })

export type AdminPromoCodes = z.infer<typeof adminPromoCodesSchema>

export const promoCodeChangedSchema = z.strictObject({ code: adminPromoCodeSchema })

export type PromoCodeChanged = z.infer<typeof promoCodeChangedSchema>

/** A user asks what a code would do to a plan's price, before the checkout. */
export const checkPromoCodeSchema = z.strictObject({
  planId: z.string().trim().min(1).max(40),
  period: planPeriodSchema,
  code: promoCodeInputSchema
})

export type CheckPromoCode = z.infer<typeof checkPromoCodeSchema>

/**
 * What a code does to the price of a plan for a period, told before the checkout: the price with no code, the first payment with it, how many payments
 * the discount lasts (nothing for every one), and whether the discount was cut so that the payment is not below the gateway's lowest price
 * (`LOWEST_PRICE_CENTS` of the prices). The buyer is told this, and the gateway takes exactly this.
 */
export const promoPriceSchema = z.strictObject({
  priceCents: z.number().int(),
  payCents: z.number().int(),
  payments: z.number().int().nullable(),
  cut: z.boolean()
})

export type PromoPrice = z.infer<typeof promoPriceSchema>

/** A code that was checked: its kind and value, as the buyer is told them, and the price it makes. */
export const checkedPromoCodeSchema = z.strictObject({
  kind: promoKindSchema,
  value: z.number().int(),
  price: promoPriceSchema
})

export type CheckedPromoCode = z.infer<typeof checkedPromoCodeSchema>
