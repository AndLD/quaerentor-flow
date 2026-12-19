import { z } from 'zod'

/** The longest email address the mail standard allows. */
const LONGEST_EMAIL = 254

/** An email as the person typed it, without the spaces around it. */
export const emailSchema = z.string().trim().max(LONGEST_EMAIL).pipe(z.email())

/** The digits of the code that the identity provider sends by email. */
export const CODE_LENGTH = 6

/** The code of a confirmation or of a reset, without the spaces around it. */
export const confirmationCodeSchema = z
  .string()
  .trim()
  .regex(new RegExp(`^\\d{${String(CODE_LENGTH)}}$`))
