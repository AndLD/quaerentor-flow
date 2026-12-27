import { z } from 'zod'
import { guestAccessLevelSchema } from '../bots/bot-invitation.js'

// The guests of a bot, and the bots shared with a user, in the admin area (task 22.5): on the pages of the bot and of the user, with the one action that an admin has,
// to end an access. An admin sees the people by name and address, as everywhere in the admin area; no invitation is here (it holds the address of someone who may have no account).

/** A guest of a bot as an admin sees them. */
export const adminGuestSchema = z.strictObject({
  userId: z.uuid(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  access: guestAccessLevelSchema,
  since: z.iso.datetime(),
  /** The access rests: the owner has more guests than their plan allows, and the oldest keep it. */
  resting: z.boolean()
})
export type AdminGuest = z.infer<typeof adminGuestSchema>

export const adminGuestListSchema = z.strictObject({ guests: z.array(adminGuestSchema) })
export type AdminGuestList = z.infer<typeof adminGuestListSchema>

/** A bot that is shared with a user, as an admin sees it on the user's page. */
export const adminSharedBotSchema = z.strictObject({
  botId: z.uuid(),
  botName: z.string(),
  ownerId: z.uuid(),
  ownerName: z.string().nullable(),
  ownerEmail: z.string().nullable(),
  access: guestAccessLevelSchema,
  since: z.iso.datetime(),
  resting: z.boolean()
})
export type AdminSharedBot = z.infer<typeof adminSharedBotSchema>

export const adminSharedBotListSchema = z.strictObject({ bots: z.array(adminSharedBotSchema) })
export type AdminSharedBotList = z.infer<typeof adminSharedBotListSchema>

/** What an admin did: the access that ended. */
export const adminGuestEndedSchema = z.strictObject({ ended: z.literal(true) })
export type AdminGuestEnded = z.infer<typeof adminGuestEndedSchema>
