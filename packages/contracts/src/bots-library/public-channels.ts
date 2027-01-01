import { MAX_PUBLIC_CHANNEL_NAME_LENGTH, MAX_PUBLIC_CHANNELS } from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { id } from '../bots/schema-parts.js'

// The Telegram channels that the owner of a bot chose to show on its public page (I-243), each with a button to join it. Nothing else of a bot's channels
// is public: a channel is shown only by its owner's switch, and the page holds the name and the address of the service that counts the press, never the link.

/** The invitation link of a private channel: Telegram's own (`https://t.me/+…` or `https://t.me/joinchat/…`) and nothing else. */
export const TELEGRAM_INVITE_LINK = /^https:\/\/t\.me\/(?:\+|joinchat\/)[A-Za-z0-9_-]{8,64}$/

/** The link that joins a channel with a public name (its `@username`). */
export const publicChannelLinkOf = (username: string): string => `https://t.me/${username.replace(/^@/, '')}`

/** Whether a link is one that a visitor may be sent to: a Telegram invitation, or the page of a channel by its public name. */
export const isJoinLink = (link: string): boolean =>
  TELEGRAM_INVITE_LINK.test(link) || /^https:\/\/t\.me\/[A-Za-z][A-Za-z0-9_]{4,31}$/.test(link)

/** The days that the figures of a channel's presses are told for, beside the total. */
export const PRESS_DAYS = 30

/** One channel that the owner switches on, as a change of the profile sends it; the set sent is the whole set that is on. */
export const publicChannelInputSchema = z.strictObject({
  /** The id of the destination of the bot; it must be a live Telegram channel of the bot. */
  destinationId: id,
  /** The name the page shows; a channel with a public name has its `@username` when none is given, a private one needs it. */
  name: z.string().trim().max(MAX_PUBLIC_CHANNEL_NAME_LENGTH).optional(),
  /** The invitation link of a private channel (a channel with a public name is joined by its name and takes none). */
  link: z.string().trim().max(200).optional()
})
export type PublicChannelInput = z.infer<typeof publicChannelInputSchema>

export const publicChannelsInputSchema = z.array(publicChannelInputSchema).max(MAX_PUBLIC_CHANNELS)

/** A Telegram channel of a bot that its owner may show, as the owner sees it in the cabinet. */
export const publicChannelOfferSchema = z.object({
  destinationId: z.string(),
  /** The address of the channel as the owner typed it: only the owner reads it. */
  address: z.string(),
  /** Whether the channel has a public name, so that it is joined by it and its owner gives no link. */
  named: z.boolean(),
  /** Whether it is switched on: what is saved, which the public sees with the next update. */
  on: z.boolean(),
  name: z.string(),
  link: z.string().nullable(),
  /** The presses of its button, counted by the service: in all and for the last days (`PRESS_DAYS`). */
  presses: z.object({ total: z.number().int().nonnegative(), recent: z.number().int().nonnegative() })
})
export type PublicChannelOffer = z.infer<typeof publicChannelOfferSchema>

/** A channel as everyone reads it: its name, and the address of the service that counts the press and leads on; never the link or the address of the channel. */
export const publicChannelSchema = z.object({ id: z.string(), name: z.string(), join: z.string() })
export type PublicChannel = z.infer<typeof publicChannelSchema>
