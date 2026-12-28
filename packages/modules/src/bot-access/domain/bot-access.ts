/** What a person is to a bot: its owner, or a guest the owner gave access to (record 0005, amended by tasks 22.1 and I-233). */
export const BOT_ACCESS = { Owner: 'owner', Manager: 'manager', Editor: 'editor', Viewer: 'viewer' } as const
export type BotAccess = (typeof BOT_ACCESS)[keyof typeof BOT_ACCESS]

/** What an owner may give a guest: to see the bot, to change what it posts, or to manage it as the owner does but for sharing, handing over and deleting it. */
export const GUEST_ACCESS = {
  Manager: BOT_ACCESS.Manager,
  Editor: BOT_ACCESS.Editor,
  Viewer: BOT_ACCESS.Viewer
} as const
export type GuestAccess = (typeof GUEST_ACCESS)[keyof typeof GUEST_ACCESS]

/**
 * What an endpoint of a bot needs of the person who calls it: to see the bot, to change what it posts, to manage it (where it posts, its keys and its public
 * page), or to be its owner. `Library` is the one way out: a route of the public library, whose use case reads a public bot for anyone and answers for no
 * access of its own.
 */
export const BOT_NEED = { View: 'view', Edit: 'edit', Manage: 'manage', Owner: 'owner', Library: 'library' } as const
export type BotNeed = (typeof BOT_NEED)[keyof typeof BOT_NEED]

/** The access each need asks for at least; the one rule of who may do what with a bot, which the guard, and nothing else, applies. */
const NEEDS: Readonly<Record<Exclude<BotNeed, typeof BOT_NEED.Library>, readonly BotAccess[]>> = {
  [BOT_NEED.View]: [BOT_ACCESS.Viewer, BOT_ACCESS.Editor, BOT_ACCESS.Manager, BOT_ACCESS.Owner],
  [BOT_NEED.Edit]: [BOT_ACCESS.Editor, BOT_ACCESS.Manager, BOT_ACCESS.Owner],
  [BOT_NEED.Manage]: [BOT_ACCESS.Manager, BOT_ACCESS.Owner],
  [BOT_NEED.Owner]: [BOT_ACCESS.Owner]
}

/** Whether a person with this access to a bot may do what the need asks. */
export const allows = (access: BotAccess, need: Exclude<BotNeed, typeof BOT_NEED.Library>): boolean =>
  NEEDS[need].includes(access)

/** The access of a stored row: a guest's word that is none of the three is the lesser one, never more (so a version that does not know the manager reads one as a viewer). */
export const guestAccessOf = (stored: string): GuestAccess =>
  stored === GUEST_ACCESS.Manager || stored === GUEST_ACCESS.Editor ? stored : GUEST_ACCESS.Viewer

/**
 * Whom an action is by, when it is not the owner: a guest's request is run as the owner's (their plan, their keys, their runs of the rolling 24 hours), and
 * these two say who really asked and with what right.
 */
export interface BotActing {
  /** The user who acts, when it is a guest; the owner when left out. */
  readonly by?: string
  /** What the one who acts is to the bot; the owner when left out. */
  readonly botAccess?: BotAccess
}

/** The user who made a change that a request of this owner's side makes: the guest who acts, else the owner. */
export const actorOf = (holder: { readonly id: string } & BotActing): string => holder.by ?? holder.id

/** What a signed-in person is to a bot, with what its owner's side of the request needs: the owner's id and the defaults of the owner's new bots. */
export interface BotStanding {
  readonly botId: string
  readonly access: BotAccess
  readonly ownerId: string
  readonly ownerLanguage: string
  readonly ownerTimeZone: string
}

/**
 * The owner of the bot a route is of, as the use cases take the owner: the signed-in user, or, when a guest asks, the owner of the bot with the guest in
 * `by` (task 22.1). What the guest starts is the owner's, by the owner's plan and keys, and the version or the run they make names the guest.
 */
export interface BotHolding extends BotActing {
  readonly id: string
  readonly language: string
  readonly timeZone: string
}
