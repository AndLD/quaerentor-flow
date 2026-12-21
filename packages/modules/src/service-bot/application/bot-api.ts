/** What the service's bot asks of Telegram: the updates that wait, and a message to a chat. An error never names the token. */
export interface BotApi {
  /** Waits up to `seconds` for updates after the confirmed `offset`; an update below it is not given again. */
  updates(offset: number, seconds: number, signal: AbortSignal): Promise<readonly unknown[]>
  send(chatId: string, text: string): Promise<void>
}
