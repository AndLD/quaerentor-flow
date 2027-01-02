import { z } from 'zod'

/** The longest text of a notice, in each language: a notice is a few lines in the list of the bell and in an email, not a letter. */
export const NOTICE_TEXT_MAX = 500

const noticeTextSchema = z.string().trim().min(1).max(NOTICE_TEXT_MAX)

/**
 * A notice to every user (task 15.6), in Ukrainian and English, and in each other language when the admin writes it: each person reads the one of
 * their own language, else the one that the order of the service gives (`textInLanguage`; I-91, 26.5). `id` is made by the page for the one
 * notice it confirmed, so that the same notice sent again (a double press, a retry) reaches nobody twice.
 */
export const sendNoticeSchema = z.strictObject({
  id: z.uuid(),
  uk: noticeTextSchema,
  en: noticeTextSchema,
  ru: noticeTextSchema.optional(),
  fr: noticeTextSchema.optional(),
  de: noticeTextSchema.optional(),
  pl: noticeTextSchema.optional(),
  /** The box "Also by email" (I-253): none follows the switch of the emails to every user; true sends the emails of this notice, false sends none. */
  alsoByEmail: z.boolean().optional()
})
export type SendNotice = z.infer<typeof sendNoticeSchema>

/** How many people a notice reaches now: the active accounts, which the preview says before it is sent. */
export const noticeAudienceSchema = z.object({ users: z.number().int().nonnegative() })
export type NoticeAudience = z.infer<typeof noticeAudienceSchema>

/** How many people the notice was handed to. */
export const noticeSentSchema = z.object({ users: z.number().int().nonnegative() })
export type NoticeSent = z.infer<typeof noticeSentSchema>
