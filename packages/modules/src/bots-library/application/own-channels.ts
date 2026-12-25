import { DIGEST_CHANNEL, NETWORK } from '@quaerentor/contracts'

// The channels and the chats that a bot posts to are never public (I-193). A text of the bot is shown as its author typed it, and nothing in it is
// guessed to be a key, an email or an address; but the bot's own channels are known exactly, so each place that names one is taken out by its exact
// name: its @username, its link of Telegram (`t.me/name`, `tg://resolve?domain=name`), its id and the links that hold the id.

/** What takes the place of a channel's name or link, so that the author and the copier see where one was. */
export const CHANNEL_MARK = '[channel]'

const escaped = (value: string): string => value.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
const HOSTS = String.raw`(?:t\.me|telegram\.me|telegram\.dog)`
const SCHEME = String.raw`(?:(?:https?:)?\/\/)?(?:www\.)?`

/** The patterns that name a channel: by its @username, or by its id, whichever its address holds. */
function patternsOf(address: string): string[] {
  const chat = address.split('/')[0] ?? ''
  if (chat.startsWith('@')) {
    const name = escaped(chat.slice(1))
    return [
      String.raw`(?<![\w.@-])${SCHEME}${HOSTS}\/(?:s\/)?${name}(?![\w])(?:\/\d+)?`,
      String.raw`tg:\/\/resolve\?domain=${name}(?![\w])(?:&post=\d+)?`,
      String.raw`(?<![\w])@${name}(?![\w])`
    ]
  }
  const digits = /^-100(\d+)$/.exec(chat)?.[1]
  if (digits === undefined) return []
  return [
    String.raw`(?<![\w.@-])${SCHEME}${HOSTS}\/c\/${digits}(?!\d)(?:\/\d+)*`,
    String.raw`tg:\/\/privatepost\?channel=${digits}(?!\d)(?:&post=\d+)?`,
    String.raw`(?<!\d)-100${digits}(?!\d)`
  ]
}

/** The expression that finds every name and link of the bot's own channels in a text, none when the bot has no channel of its own. */
export function ownChannelsPattern(
  destinations: readonly { readonly network: string; readonly channel: string }[]
): RegExp | null {
  const patterns = destinations
    .filter(({ network, channel }) => network !== NETWORK.Digest && channel !== DIGEST_CHANNEL)
    .flatMap(({ channel }) => patternsOf(channel))
  return patterns.length === 0 ? null : new RegExp(patterns.join('|'), 'gi')
}

/** A value of settings (text, list or object, as stored in JSON) with the bot's own channels taken out of every text in it. */
export function withoutOwnChannels<Value>(value: Value, pattern: RegExp | null): Value {
  if (pattern === null) return value
  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') return node.replace(pattern, CHANNEL_MARK)
    if (Array.isArray(node)) return node.map(walk)
    if (typeof node === 'object' && node !== null) {
      return Object.fromEntries(Object.entries(node).map(([key, each]) => [key, walk(each)]))
    }
    return node
  }
  return walk(value) as Value
}
