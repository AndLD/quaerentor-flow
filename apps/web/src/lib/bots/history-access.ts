import { BOT_HISTORY_FOR_USERS } from '@quaerentor/contracts'

/**
 * Whether the history of a bot's versions is open to its user (I-222): the link on the bot's page and its two pages read this, and the API's routes read the same
 * switch of the contracts. A function and not the constant, so that a test holds both states.
 */
export function historyOpenToUsers(): boolean {
  return BOT_HISTORY_FOR_USERS
}
