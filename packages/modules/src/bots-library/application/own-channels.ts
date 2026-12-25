import { DIGEST_CHANNEL, NETWORK } from '@quaerentor/contracts'

// The channels and the chats that a bot posts to are never public (I-193). A text of the bot is shown as its author typed it, and nothing in it is
// guessed to be a key, an email or an address; but the bot's own channels are known exactly, so each place that names one is taken out by its exact
// name: its @username, its link of Telegram (`t.me/name`, `tg://resolve?domain=name`), its id and the links that hold the id.

/** What takes the place of a channel's name or link, so that the author and the copier see where one was. */
export const CHANNEL_MARK = '[channel]'

const escaped = (value: string): string => value.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
const HOSTS = String.raw`(?:t\.me|telegram\.me|telegram\.dog)`
const SCHEME = String.raw`(?:(?:https?:)?\/\/)?(?:[^\s/@]+@)?(?:www\.)?`
const PORT = String.raw`(?::\d+)?`
/** What may stand before the name in the path of a link of Telegram: a preview (`s/`), a boost, an invitation by name. */
const KIND = String.raw`(?:(?:s|boost|joinchat)\/)?`

/** The patterns that name a channel: by its @username, or by its id, whichever its address holds. */
function patternsOf(address: string): string[] {
  const chat = address.split('/')[0] ?? ''
  if (chat.startsWith('@')) {
    const name = escaped(chat.slice(1))
    return [
      String.raw`(?<![\w.@-])${SCHEME}${HOSTS}${PORT}\/${KIND}${name}(?![\w])(?:\/\d+)?`,
      String.raw`(?<![\w.@-])(?:(?:https?:)?\/\/)?${name}\.${HOSTS}(?![\w.-])(?:\/\d+)?`,
      String.raw`tg:(?:\/\/)?resolve\?(?:[^\s&]*&)*domain=${name}(?![\w])(?:&[^\s&]*)*`,
      String.raw`(?<![\w])(?:@|%40)${name}(?![\w])`
    ]
  }
  const digits = /^-100(\d+)$/.exec(chat)?.[1]
  if (digits === undefined) return []
  return [
    String.raw`(?<![\w.@-])${SCHEME}${HOSTS}${PORT}\/c\/${digits}(?!\d)(?:\/\d+)*`,
    String.raw`tg:(?:\/\/)?privatepost\?(?:[^\s&]*&)*channel=${digits}(?!\d)(?:&[^\s&]*)*`,
    String.raw`(?<!\d)(?:-|%2D)100${digits}(?!\d)`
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

/** What stands for an address of a setting that was one of the channel's own: a setting that must be an address stays a valid one. */
export const CHANNEL_ADDRESS = 'https://channel.invalid/'

/** The fields of the settings whose value must be an address, which a mark in the place of the whole of it would make unreadable. */
const ADDRESS_FIELDS = new Set(['url', 'link'])

/** A value of settings (text, list or object, as stored in JSON) with the bot's own channels taken out of every text in it. */
export function withoutOwnChannels<Value>(value: Value, pattern: RegExp | null): Value {
  if (pattern === null) return value
  const walk = (node: unknown, field = ''): unknown => {
    if (typeof node === 'string') {
      const cleaned = node.replace(pattern, CHANNEL_MARK)
      return ADDRESS_FIELDS.has(field) && cleaned !== node && !/^https?:\/\//i.test(cleaned) ? CHANNEL_ADDRESS : cleaned
    }
    if (Array.isArray(node)) return node.map((each) => walk(each, field))
    if (typeof node === 'object' && node !== null) {
      return Object.fromEntries(Object.entries(node).map(([key, each]) => [key, walk(each, key)]))
    }
    return node
  }
  return walk(value) as Value
}
