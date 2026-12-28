import { BOT_ACCESS, type BotActing } from './bot-access.js'

/**
 * What a manager of a bot does that its owner is told at once (task I-233): who did it, never a value. A manager gives and takes away what the owner would, and
 * the owner answers for it, so each of these is told.
 */
export const MANAGER_ACT = {
  Published: 'published',
  LibraryUpdated: 'library_updated',
  TakenOut: 'taken_out',
  AuthorShown: 'author_shown',
  AuthorHidden: 'author_hidden',
  ChannelAdded: 'channel_added',
  ChannelRemoved: 'channel_removed',
  TokenGiven: 'token_given',
  TokenRemoved: 'token_removed',
  KeyGiven: 'key_given',
  KeyRemoved: 'key_removed',
  SecretGiven: 'secret_given',
  SecretRemoved: 'secret_removed'
} as const
export type ManagerAct = (typeof MANAGER_ACT)[keyof typeof MANAGER_ACT]

/** What a guest may give a bot that stays with it when their access ends, and so is kept with who gave it (the owner sees it). */
export const GIFT_KIND = { ChannelToken: 'channel_token', ApiKey: 'api_key', RequestSecret: 'request_secret' } as const
export type GiftKind = (typeof GIFT_KIND)[keyof typeof GIFT_KIND]

/** The token of the part that tells the owner what a manager did, among the providers. */
export const MANAGER_NOTICES = Symbol('ManagerNotices')

/** Tells the owner of a bot what its manager did. A notice that fails never undoes what was done. */
export interface ManagerNoticing {
  /** `by` is the manager's user id; the owner is told with the manager's name or their masked address. Nothing is told for anyone who is not a manager of the bot. */
  told(by: string, botId: string, acts: readonly ManagerAct[]): Promise<void>
  /** Whether the user is still a manager of the bot whose access does not rest: a wait that a manager began ends when they are not. */
  holds(by: string, botId: string): Promise<boolean>
}

/** The token of the part that keeps who gave what to a bot, among the providers. */
export const BOT_GIFTS = Symbol('BotGifts')

/** Keeps, for a bot, which of its secrets a guest gave: those stay with the bot when the guest's access ends, and the owner is told who gave each. */
export interface BotGifting {
  /** The secret `ref` of the kind was given by a guest (`by`), or by the owner (`null`: nothing is kept of it). */
  given(botId: string, kind: GiftKind, ref: string, by: string | null): Promise<void>
  /** The secret was taken away. */
  taken(botId: string, kind: GiftKind, ref: string): Promise<void>
}

/** Tells the owner what the manager who acts did, when it is a manager who acts; nothing for the owner and for the other guests. */
export async function tellOwner(
  notices: ManagerNoticing,
  holder: BotActing,
  botId: string,
  ...acts: readonly ManagerAct[]
): Promise<void> {
  if (holder.botAccess === BOT_ACCESS.Manager && holder.by !== undefined) await notices.told(holder.by, botId, acts)
}

/** Notes who gave a secret: a guest, or none for the owner, whose gift is the bot's own and clears an earlier note of a guest's. */
export const noteGift = (
  gifts: BotGifting,
  holder: BotActing,
  botId: string,
  kind: GiftKind,
  ref: string
): Promise<void> => gifts.given(botId, kind, ref, holder.by ?? null)
