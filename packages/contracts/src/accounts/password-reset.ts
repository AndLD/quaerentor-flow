import { z } from 'zod'
import { confirmationCodeSchema, emailSchema } from './fields.js'
import { newPasswordSchema } from './password.js'

// The reset of a forgotten password (record 0005): a code by email, then the code with the new password.

export const forgotPasswordSchema = z.strictObject({ email: emailSchema })

export const resetPasswordSchema = z.strictObject({
  email: emailSchema,
  code: confirmationCodeSchema,
  password: newPasswordSchema
})

export const changedSchema = z.object({ changed: z.literal(true) })

export type ForgotPassword = z.infer<typeof forgotPasswordSchema>
export type ResetPassword = z.infer<typeof resetPasswordSchema>
export type Changed = z.infer<typeof changedSchema>
