/** Where the key of a provider can come from, for a run of a bot (I-188, task 13.21). */
export const KEY_SOURCE = {
  /** The bot's own key. */
  Bot: 'bot',
  /** The key of the user's account, which all the bots of the account share. */
  Account: 'account',
  /** A key of the service, for a user whom an admin put on the service's keys. */
  Service: 'service'
} as const
export type KeySource = (typeof KEY_SOURCE)[keyof typeof KEY_SOURCE]

/** What is held for one provider, and whether the user is on the service's keys. */
export interface HeldKeys {
  /** The bot's own key is saved. */
  readonly bot: boolean
  /** The user's key of the account is saved. */
  readonly account: boolean
  /** An admin put the user on the service's keys: their own keys stay saved and are not used. */
  readonly service?: boolean
}

/**
 * The one place that chooses the key a bot's runs send their requests of a provider with: the service's for a user an admin put on them
 * (whatever keys the user saved), else the bot's own when it has one, else the account's, else none. It is the only code that decides, and
 * the choice is made before any request, so a key that fails or is spent is never followed by another source: the run fails with that key's
 * reason. A new origin of keys is one more source here, and nowhere else.
 */
export function chooseKey({ bot, account, service = false }: HeldKeys): KeySource | null {
  if (service) return KEY_SOURCE.Service
  if (bot) return KEY_SOURCE.Bot
  return account ? KEY_SOURCE.Account : null
}
