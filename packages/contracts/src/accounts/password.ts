import { z } from 'zod'

/** The shortest password the user pool takes; the pool's policy in deploy/terraform/identity has the same number. */
export const MIN_PASSWORD_LENGTH = 10

/** The longest password the user pool takes. */
export const LONGEST_PASSWORD = 256

/** A password that someone chooses: sign-up and reset. A sign-in takes any password the person once chose, so it has no such rule. */
export const newPasswordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH)
  .max(LONGEST_PASSWORD)
  // Cognito refuses a password with white space at either end
  .refine((password) => password === password.trim(), 'No white space at either end')
