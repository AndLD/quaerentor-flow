import { z } from 'zod'

// The invitation of a person to a bot (task 22.3): what the owner gives, what the owner and the person are told, and the job of the email.

/** How long an invitation waits for its answer (the time on the waiting list does not count). */
export const INVITATION_DAYS = 14

/** How many invitations one user may send in a day, answered or not: the abuse of the form is bounded. */
export const INVITATIONS_PER_DAY = 20

/** What an owner gives a guest: to see the bot, or to change what it posts (the product's table of sharing). */
export const GUEST_ACCESS_LEVEL = { Viewer: 'viewer', Editor: 'editor' } as const
export const guestAccessLevelSchema = z.enum(GUEST_ACCESS_LEVEL)
export type GuestAccessLevel = z.infer<typeof guestAccessLevelSchema>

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
  access: guestAccessLevelSchema,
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

export const changeGuestAccessSchema = z.object({ access: guestAccessLevelSchema })
export type ChangeGuestAccess = z.infer<typeof changeGuestAccessSchema>

/** An invitation as the person it is for sees it, before they accept. The bot is not opened by it. */
export const myInvitationSchema = z.object({
  id: z.uuid(),
  botName: z.string(),
  ownerName: z.string(),
  access: guestAccessLevelSchema,
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime()
})
export type MyInvitation = z.infer<typeof myInvitationSchema>

export const myInvitationListSchema = z.object({ invitations: z.array(myInvitationSchema) })
export type MyInvitationList = z.infer<typeof myInvitationListSchema>

/** The token of an invitation's link, which the page of the link gives back to learn what it opens. */
export const openInvitationSchema = z.object({ token: z.string().min(1).max(2000) })
export type OpenInvitation = z.infer<typeof openInvitationSchema>

/** A refusal; `refuseOwner` also refuses every invitation of the same owner from now on, and the owner is not told. */
export const declineInvitationSchema = z.object({ refuseOwner: z.boolean().optional() })
export type DeclineInvitation = z.infer<typeof declineInvitationSchema>

/** What an accepted invitation opened: the bot, and the access. */
export const acceptedInvitationSchema = z.object({ botId: z.uuid(), access: guestAccessLevelSchema })
export type AcceptedInvitation = z.infer<typeof acceptedInvitationSchema>

/**
 * The job that tells and emails the person an invitation is for: the id of the invitation, and whether the service sent emails when it was made (an
 * invitation made before the emails are on is never emailed later), never an address.
 */
export const botInvitationJobSchema = z.object({ invitationId: z.uuid(), email: z.boolean() })
export type BotInvitationJob = z.infer<typeof botInvitationJobSchema>

/** The ids of an invitation's job: the first send of an invitation, once, and not again for it. */
export const botInvitationJobId = (invitationId: string): string => `invitation-${invitationId}`
