/** Why a call with a bot's token failed. */
export const TELEGRAM_FAILURE = {
  /** Telegram does not know the token. */
  Refused: 'refused',
  /** The bot's updates are taken elsewhere: a webhook, or another program that asks for them. */
  Busy: 'busy',
  /** Telegram did not answer, or answered that it would not. */
  Unavailable: 'unavailable'
} as const
export type TelegramFailure = (typeof TELEGRAM_FAILURE)[keyof typeof TELEGRAM_FAILURE]

/** A failed call; its words never name the token. */
export class TelegramCallFailed extends Error {
  constructor(
    readonly failure: TelegramFailure,
    message: string
  ) {
    super(message)
    this.name = 'TelegramCallFailed'
  }
}

export interface TelegramBotProfile {
  readonly id: string
  readonly username: string
  readonly name: string
}

export interface TelegramChatProfile {
  readonly title: string
  readonly username?: string
  /** The id of the small picture's file, if the chat has one */
  readonly photoFileId?: string
}

/** The calls of the Bot API with a given bot's token. Each throws `TelegramCallFailed`. */
export interface TelegramBotsApi {
  me(token: string): Promise<TelegramBotProfile>
  updates(token: string, offset: number, seconds: number, signal: AbortSignal): Promise<readonly unknown[]>
  send(token: string, chatId: string, text: string, replyMarkup?: object): Promise<void>
  chat(token: string, chatId: string): Promise<TelegramChatProfile>
  /** The picture as a data URL, or nothing when it cannot be had or is too large. */
  photo(token: string, fileId: string): Promise<string | null>
  /** The token of a bot that the bot of `managerToken` manages. */
  managedBotToken(managerToken: string, telegramBotId: string): Promise<string>
  /** Revokes the managed bot's token and gives its new one. */
  replaceManagedBotToken(managerToken: string, telegramBotId: string): Promise<string>
}
