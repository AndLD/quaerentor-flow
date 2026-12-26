import { z } from 'zod'
import { offeredLanguageSchema } from '../bots/languages.js'
import { isTimeZone } from '../bots/bot-configuration.js'
import { confirmationCodeSchema, emailSchema } from './fields.js'
import { LONGEST_PASSWORD, newPasswordSchema } from './password.js'

// The profile and the settings of the signed-in user (task 12.3): their name, avatar, email, password, language and time zone.

/** The longest name a user may give themselves. */
export const LONGEST_NAME = 80

/** The largest avatar kept, decoded: the web app sends a 256-pixel square, a few kilobytes. */
export const LONGEST_AVATAR_BYTES = 64 * 1024

/** The only kind of picture an avatar is. */
export const AVATAR_CONTENT_TYPE = 'image/jpeg'

/** The name of an avatar's file under `/files/avatars/`: an id and the extension, nothing else. */
export const AVATAR_FILE_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/

/** What a request of the API may hold at most (its body parser's limit), so that a picture that is too large is told as such, not as a bad body. */
const LONGEST_IMAGE_TEXT = 100_000

export const updateAccountSchema = z
  .strictObject({
    /** An empty name clears it. */
    name: z.string().trim().max(LONGEST_NAME).optional(),
    language: offeredLanguageSchema.optional(),
    timeZone: z.string().refine(isTimeZone, 'must be a time zone such as Europe/Kyiv').optional(),
    /** Finished or skipped, or `false` to start it again (task 12.10). */
    onboardingDone: z.boolean().optional(),
    tourDone: z.boolean().optional()
  })
  .refine((change) => Object.keys(change).length > 0, 'Change at least one value')

/** A new email, which the identity provider confirms with a code before it replaces the old one. */
/** A new email, with the account's password: a session alone does not change where the account's codes go (task 12.17). */
export const changeEmailSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(LONGEST_PASSWORD)
})

export const confirmEmailChangeSchema = z.strictObject({ code: confirmationCodeSchema })

export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1).max(LONGEST_PASSWORD),
  newPassword: newPasswordSchema
})

/** A picture, in base64: the API checks that it is a JPEG of at most `LONGEST_AVATAR_BYTES`. */
export const avatarSchema = z.strictObject({
  image: z
    .string()
    .min(1)
    .max(LONGEST_IMAGE_TEXT)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/)
})

export type UpdateAccount = z.infer<typeof updateAccountSchema>
export type ChangeEmail = z.infer<typeof changeEmailSchema>
export type ConfirmEmailChange = z.infer<typeof confirmEmailChangeSchema>
export type ChangePassword = z.infer<typeof changePasswordSchema>
export type Avatar = z.infer<typeof avatarSchema>
