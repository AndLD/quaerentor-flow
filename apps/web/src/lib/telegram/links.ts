// The addresses of Telegram that the connecting of a channel opens (task 21.10).

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

/** A username for a new bot: a few random letters, so that it is free, and the ending every bot's has. */
export function suggestedUsername(random: () => number = Math.random): string {
  const letters = Array.from({ length: 8 }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join('')
  return `qf_${letters}_bot`
}

/** Telegram's own page that makes a bot which the service's bot manages. */
export const newBotUrl = (manager: string, username: string, name: string): string =>
  `https://t.me/newbot/${manager}/${username}?name=${encodeURIComponent(name.slice(0, 64))}`

/** The list of the user's channels, in which choosing one adds the bot with the rights it needs, with no chat opened. */
export const addToChannelUrl = (username: string): string =>
  `https://t.me/${username}?startchannel&admin=post_messages+delete_messages`

/** The private chat with the user's bot, whose button makes a new channel. */
export const botChatUrl = (username: string): string => `https://t.me/${username}?start=channel`
