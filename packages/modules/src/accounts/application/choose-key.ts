/** Where the key of a provider can come from, for a run of a bot (I-188). */
export const KEY_SOURCE = {
  /** The bot's own key. */
  Bot: 'bot',
  /** The key of the user's account, which all the bots of the account share. */
  Account: 'account'
} as const
export type KeySource = (typeof KEY_SOURCE)[keyof typeof KEY_SOURCE]

/** Which keys of one provider are held: the bot's own, and the user's. */
export interface HeldKeys {
  readonly bot: boolean
  readonly account: boolean
}

/**
 * The one place that chooses the key a bot's runs send their requests of a provider with: the bot's own when it has one, else the account's,
 * else none. It is the only code that decides, and the choice is made before any request, so a bot's own key that fails or is spent is never
 * followed by the account's: the run fails with that key's reason. A new origin of keys (the service's, for a user an admin chose, task 13.21)
 * is one more source here, and nowhere else.
 */
export function chooseKey({ bot, account }: HeldKeys): KeySource | null {
  if (bot) return KEY_SOURCE.Bot
  return account ? KEY_SOURCE.Account : null
}
