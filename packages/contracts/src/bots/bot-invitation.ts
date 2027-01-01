import { z } from 'zod'

// The invitation of a person to a bot (task 22.3): what the owner gives, what the owner and the person are told, and the job of the email.

/** How long an invitation waits for its answer (the time on the waiting list does not count). */
export const INVITATION_DAYS = 14

/** How many invitations one user may send in a day, answered or not: the abuse of the form is bounded. */
export const INVITATIONS_PER_DAY = 20

/** What an owner gives a guest: to see the bot, to change what it posts, or to manage it as the owner does but for sharing it, handing it over and deleting it (the product's table of sharing). */
export const GUEST_ACCESS_LEVEL = { Viewer: 'viewer', Editor: 'editor', Manager: 'manager' } as const
export const guestAccessLevelSchema = z.enum(GUEST_ACCESS_LEVEL)
export type GuestAccessLevel = z.infer<typeof guestAccessLevelSchema>

/**
 * What an invitation gives: the access of a guest, or the bot itself (task 22.6: the offer to hand a bot over is an invitation whose access is `owner`, which
 * the owner makes with the address and what they themselves stay as).
 */
export const INVITATION_ACCESS = { ...GUEST_ACCESS_LEVEL, Owner: 'owner' } as const
export const invitationAccessSchema = z.enum(INVITATION_ACCESS)
export type InvitationAccess = z.infer<typeof invitationAccessSchema>

/** What the owner stays as after a handover: an editor, a viewer, or not at all (task 22.6). */
export const HANDOVER_KEEPS = { Manager: 'manager', Editor: 'editor', Viewer: 'viewer', None: 'none' } as const
export const handoverKeepsSchema = z.enum(HANDOVER_KEEPS)
export type HandoverKeeps = z.infer<typeof handoverKeepsSchema>

/** What an owner gives to hand a bot over: the address, and what they stay as. No text is taken. */
export const handBotOverSchema = z.object({
  email: z.string().trim().max(254).pipe(z.email()),
  keeps: handoverKeepsSchema
})
export type HandBotOver = z.infer<typeof handBotOverSchema>

/** What an owner gives: an email and an access. No text is taken, so none goes into the email. */
export const inviteGuestSchema = z.object({
  email: z.string().trim().max(254).pipe(z.email()),
  access: guestAccessLevelSchema
})
export type InviteGuest = z.infer<typeof inviteGuestSchema>

/** An invitation that waits, as its owner sees it: the address they typed, never whether it has an account. */
export const botInvitationSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  access: invitationAccessSchema,
  /** For an offer to hand the bot over: what the owner stays as. */
  keeps: handoverKeepsSchema.optional(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime()
})
export type BotInvitation = z.infer<typeof botInvitationSchema>

/**
 * The answer to an invitation: the same for an address with an account and one without. `emailGoesOut` says whether the service sends emails at all
 * (it sends none until 16.7), never whether this one will reach anyone, so that the page can ask the owner to send `link` themselves.
 */
export const invitedSchema = z.object({
  invitation: botInvitationSchema,
  link: z.string(),
  emailGoesOut: z.boolean()
})
export type Invited = z.infer<typeof invitedSchema>

export const botInvitationListSchema = z.object({
  invitations: z.array(botInvitationSchema),
  emailGoesOut: z.boolean()
})
export type BotInvitationList = z.infer<typeof botInvitationListSchema>

/** The link of an invitation that waits, made again for a copy; the link of the email is not ended by it. */
export const invitationLinkSchema = z.object({ link: z.string() })
export type InvitationLink = z.infer<typeof invitationLinkSchema>

/** A guest of a bot as its owner sees them: a name, or the address masked, and never the address. */
export const botGuestSchema = z.object({
  userId: z.uuid(),
  label: z.string(),
  access: guestAccessLevelSchema,
  since: z.iso.datetime(),
  /** The guest's access rests for now: the owner has more guests than their plan allows, and the oldest keep it (task 22.5). */
  resting: z.boolean()
})
export type BotGuest = z.infer<typeof botGuestSchema>

export const botGuestListSchema = z.object({ guests: z.array(botGuestSchema) })
export type BotGuestList = z.infer<typeof botGuestListSchema>

/** What a guest may give to a bot that stays with it when their access ends (task I-233). */
export const BOT_GIFT_KIND = {
  ChannelToken: 'channel_token',
  ApiKey: 'api_key',
  RequestSecret: 'request_secret'
} as const
export const botGiftKindSchema = z.enum(BOT_GIFT_KIND)
export type BotGiftKind = z.infer<typeof botGiftKindSchema>

/**
 * A secret that a guest gave to a bot, and who: `ref` is the id of the channel, the provider of the key or the name of the secret; `by` is the guest's name or
 * masked address, none when their account is erased (the page says a former guest). No value or hint of it is here.
 */
export const botGiftSchema = z.object({
  kind: botGiftKindSchema,
  ref: z.string(),
  by: z.string().nullable(),
  at: z.iso.datetime()
})
export type BotGift = z.infer<typeof botGiftSchema>

export const botGiftListSchema = z.object({ gifts: z.array(botGiftSchema) })
export type BotGiftList = z.infer<typeof botGiftListSchema>

export const changeGuestAccessSchema = z.object({ access: guestAccessLevelSchema })
export type ChangeGuestAccess = z.infer<typeof changeGuestAccessSchema>

/** An invitation as the person it is for sees it, before they accept. The bot is not opened by it. */
export const myInvitationSchema = z.object({
  id: z.uuid(),
  botName: z.string(),
  ownerName: z.string(),
  access: invitationAccessSchema,
  /** For an offer of the bot itself: what its owner stays as. */
  keeps: handoverKeepsSchema.optional(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime()
})
export type MyInvitation = z.infer<typeof myInvitationSchema>

export const myInvitationListSchema = z.object({ invitations: z.array(myInvitationSchema) })
export type MyInvitationList = z.infer<typeof myInvitationListSchema>

/** What a signed-in person is to a bot: its owner, or a guest with an access (the cabinet's pages show only what the access allows). */
export const BOT_STANDING = { Owner: 'owner', Manager: 'manager', Editor: 'editor', Viewer: 'viewer' } as const
export const botStandingAccessSchema = z.enum(BOT_STANDING)
export type BotStandingAccess = z.infer<typeof botStandingAccessSchema>

/** Who saved the newest version of a bot's settings, and when: a person by their name or masked address (never the address), or the service or an admin. */
export const savedBySchema = z.object({
  by: z.enum(['user', 'admin', 'service', 'unknown']),
  /** The name of the person, else their address masked; none when no person saved it, or their account is gone. */
  label: z.string().nullable(),
  /** The signed-in person saved it themselves. */
  mine: z.boolean(),
  version: z.number().int(),
  at: z.iso.datetime()
})
export type SavedBy = z.infer<typeof savedBySchema>

/** What the signed-in person is to a bot, whose owner it is, how many guests it has (for its owner) and who saved its settings last. */
export const botStandingSchema = z.object({
  access: botStandingAccessSchema,
  ownerName: z.string(),
  guests: z.number().int().nonnegative(),
  lastSaved: savedBySchema.nullable()
})
export type BotStanding = z.infer<typeof botStandingSchema>

/** A bot that another user shared with the signed-in one, as the list of the cabinet shows it. */
export const sharedBotSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  state: z.enum(['active', 'paused']),
  pauseReason: z.enum(['user', 'failures', 'blocked', 'no_chat', 'handover', 'plan']).optional(),
  version: z.number().int(),
  updatedAt: z.iso.datetime(),
  access: guestAccessLevelSchema,
  ownerName: z.string()
})
export type SharedBot = z.infer<typeof sharedBotSchema>

/** The bots shared with the signed-in user, and how many guests each of their own bots has (a bot with none is left out). */
export const botSharingSchema = z.object({
  shared: z.array(sharedBotSchema),
  guestCounts: z.record(z.uuid(), z.number().int().positive())
})
export type BotSharing = z.infer<typeof botSharingSchema>

/** The token of an invitation's link, which the page of the link gives back to learn what it opens. */
export const openInvitationSchema = z.object({ token: z.string().min(1).max(2000) })
export type OpenInvitation = z.infer<typeof openInvitationSchema>

/** A refusal; `refuseOwner` also refuses every invitation of the same owner from now on, and the owner is not told. */
export const declineInvitationSchema = z.object({ refuseOwner: z.boolean().optional() })
export type DeclineInvitation = z.infer<typeof declineInvitationSchema>

/** What an accepted invitation opened: the bot, and the access. */
export const acceptedInvitationSchema = z.object({ botId: z.uuid(), access: invitationAccessSchema })
export type AcceptedInvitation = z.infer<typeof acceptedInvitationSchema>

/**
 * The job that tells and emails the person an invitation is for: the id of the invitation, and whether the service sent emails when it was made (an
 * invitation made before the emails are on is never emailed later), never an address.
 */
export const botInvitationJobSchema = z.object({ invitationId: z.uuid(), email: z.boolean() })
export type BotInvitationJob = z.infer<typeof botInvitationJobSchema>

/** The ids of an invitation's job: the first send of an invitation, once, and not again for it. */
export const botInvitationJobId = (invitationId: string): string => `invitation-${invitationId}`
