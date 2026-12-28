import { z } from 'zod'
import { BOT_LANGUAGE } from '../bots/configuration-terms.js'

/**
 * The code of an invitation link, which the page of the invitation gives back to learn what the link opens (task 27.5). It travels in the body of
 * a POST, never in an address, so that no log of a proxy or of the API holds it.
 */
export const openReaderInvitationSchema = z.object({ code: z.string().min(1).max(200) })
export type OpenReaderInvitation = z.infer<typeof openReaderInvitationSchema>

/** What a working link opens for a person who has no account: the language the page is in, the bot's name where the link is for one, and the address in Telegram. */
export const readerInvitationPageSchema = z.object({
  language: z.enum(Object.values(BOT_LANGUAGE)),
  botName: z.string().optional(),
  telegramUrl: z.url()
})
export type ReaderInvitationPage = z.infer<typeof readerInvitationPageSchema>
