import { telegramTargetOf } from '@quaerentor/contracts'
import { CONNECTION_STATE } from '@quaerentor/contracts'
import type { ConnectionRecord, FoundChannel } from './records.js'

/** How long a connecting waits for the user, from its start or from their confirmation. */
export const CONNECTION_LIFETIME_MS = 15 * 60_000

/** The address of a channel in a bot's configuration: its `@username`, else its `-100…` id. */
export const addressOf = ({ chatId, username }: FoundChannel): string =>
  username === undefined ? chatId : `@${username}`

/** Both ways a configuration may name the chat, which `holding` looks for. */
export const namesOf = ({ chatId, username }: FoundChannel): string[] =>
  username === undefined ? [chatId] : [chatId, `@${username}`]

/** Whether a destination's address names the channel: by its id or by its `@username`, in any case. */
export function isChannel(address: string, channel: FoundChannel): boolean {
  const chat = telegramTargetOf(address).chat.toLowerCase()
  return namesOf(channel).some((name) => name.toLowerCase() === chat)
}

/** A connecting that still goes on at `now`: it waits for the user or the runner. */
export function isLive({ state, expiresAt }: ConnectionRecord, now: Date): boolean {
  return state !== CONNECTION_STATE.Connected && state !== CONNECTION_STATE.Ended && expiresAt > now
}
