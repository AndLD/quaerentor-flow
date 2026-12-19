/** What another module keeps of a bot and a copy of it takes too; the module that owns it gives it. */
export interface BotCopies {
  copy(fromBotId: string, toBotId: string): Promise<void>
}

export const BOT_COPIES = Symbol('BotCopies')
