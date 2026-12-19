import { z } from 'zod'
import { BOT_LANGUAGE } from '../bots/configuration-terms.js'
import { confirmationCodeSchema, emailSchema } from './fields.js'
import { newPasswordSchema } from './password.js'

// Signing up and confirming the email (record 0005). The terms are only required to be accepted here: the version accepted and the links to the
// texts are task 14.5.

export const signUpSchema = z.strictObject({
  email: emailSchema,
  password: newPasswordSchema,
  /** The language of the person's pages and of the emails they get. */
  language: z.enum(BOT_LANGUAGE),
  acceptsTerms: z.literal(true)
})

export const confirmSignUpSchema = z.strictObject({ email: emailSchema, code: confirmationCodeSchema })

/** A new code of the confirmation. */
export const resendConfirmationSchema = z.strictObject({ email: emailSchema })

/** A code was sent, or would have been: the answer is the same for a person who has no account. */
export const sentSchema = z.object({ sent: z.literal(true) })

export const confirmedSchema = z.object({ confirmed: z.literal(true) })

export type SignUp = z.infer<typeof signUpSchema>
export type ConfirmSignUp = z.infer<typeof confirmSignUpSchema>
export type ResendConfirmation = z.infer<typeof resendConfirmationSchema>
export type Sent = z.infer<typeof sentSchema>
export type Confirmed = z.infer<typeof confirmedSchema>
