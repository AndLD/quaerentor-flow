import type { BotConfiguration } from '@quaerentor/contracts'

/** What another module keeps of a bot and a copy of it takes too; the module that owns it gives it. */
export interface BotCopies {
  copy(fromBotId: string, toBotId: string): Promise<void>
  /** The configuration without what the bot's owner keeps private and a copy of another user must not read: a private feed's address may hold a key (task 22.1). */
  withoutPrivate(fromBotId: string, configuration: BotConfiguration): Promise<BotConfiguration>
}

export const BOT_COPIES = Symbol('BotCopies')
