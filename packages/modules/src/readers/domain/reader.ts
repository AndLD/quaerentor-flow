import type { ReaderLanguage } from './reader-language.js'

/** Where a reader stands: gets posts, stopped by themselves, or removed by an admin. */
export const READER_STATE = {
  Active: 'active',
  /** A block, `/stop` or the leaving of the chat in the cabinet: any working link and Start brings the person back */
  Stopped: 'stopped',
  /** An admin removed them: an old link does not let them in */
  Removed: 'removed'
} as const
export type ReaderState = (typeof READER_STATE)[keyof typeof READER_STATE]

/** A Telegram account that is a reader, found by its numeric id. */
export interface Reader {
  readonly telegramId: string
  readonly nickname?: string
  readonly name: string
  /** The account's language where the chat is joined to one, else the reader's own */
  readonly language: ReaderLanguage
  readonly state: ReaderState
  /** A removed person who pressed Start again */
  readonly wantsBack: boolean
}

/** What Telegram tells of the person who writes: the labels, which may change or pass to another person. */
export interface Person {
  readonly telegramId: string
  readonly nickname?: string
  readonly name: string
  /** `language_code` of their Telegram */
  readonly phoneLanguage?: string
}

/** A reader of a bot, as the sending of the bot's posts needs them. */
export interface ReaderOfBot {
  /** The chat to send to: Telegram's id of the person */
  readonly telegramId: string
  readonly language: ReaderLanguage
}
