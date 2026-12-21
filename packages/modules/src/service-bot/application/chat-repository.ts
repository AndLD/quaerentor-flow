import type { TelegramLinkState } from '@quaerentor/contracts'

/** A private chat joined to an account: personal data, which goes with the account. */
export interface JoinedChat {
  readonly userId: string
  readonly chatId: string
  /** The name of the Telegram account, as the page shows it */
  readonly name: string
  readonly joinedAt: Date
}

/** The newest link a user asked for. */
export interface LinkCode {
  readonly userId: string
  readonly digest: string
  /**
   * The chat of another account that the code is about: the one found (`taken`), or the one the user confirmed to move here (`waiting`);
   * none for a code that moves no chat
   */
  readonly chatId?: string
  readonly state: TelegramLinkState
  readonly expiresAt: Date
}

export interface ChatRepository {
  chatOfUser(userId: string): Promise<JoinedChat | null>
  chatOfTelegram(chatId: string): Promise<JoinedChat | null>
  codeOfUser(userId: string): Promise<LinkCode | null>
  /** Puts the code in place of the user's earlier one. */
  saveCode(code: LinkCode): Promise<void>
  /** Keeps a claimed code as one whose chat was taken, unless the user asked for a new link meanwhile. */
  keepTaken(code: LinkCode): Promise<void>
  /** Takes a waiting code that has not ended out of the store, once: a second claim of it gets nothing. */
  claimCode(digest: string, now: Date): Promise<LinkCode | null>
  /** Joins the chat, leaving the user's earlier one and the chat's earlier account. */
  join(chat: JoinedChat): Promise<void>
  /** Leaves the user's chat and drops their link; false when no chat was joined. */
  leaveOfUser(userId: string): Promise<boolean>
  /** False when the chat was joined to no one. */
  leaveOfTelegram(chatId: string): Promise<boolean>
}
