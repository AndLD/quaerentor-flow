import { publicText, withoutKeys } from './public-text.js'

// The post of a run that the public may read (task 25.4): the text that a channel got, in Telegram's HTML, rebuilt tag by tag from the few that a
// page shows, so that nothing of the text but its words, its formatting and its links to web pages is told. A text of a post is made of what the
// bot found on the web and of the lines the author's template wrote, so it may hold a key in a link, a handle or the name of the author's own
// channel, and each of them is cleaned as the rest of the public view is.

/** A host of Telegram, with the dot that ends a name in full, and its web client and its mirror. */
const TELEGRAM_HOST = /(?:^|\.)(?:t\.me|telegram\.(?:me|dog|org)|telesco\.pe)\.?$/i
/** Telegram's host anywhere in an address, for the address that another one carries in its query. */
const TELEGRAM_ANYWHERE = /(?:^|[^a-z0-9])(?:t\.me|telegram\.(?:me|dog|org)|telesco\.pe)(?![a-z0-9-])/i
/** A name of a query parameter that carries a secret or a signature, with any prefix or suffix: `access_token`, `X-Amz-Signature`, `client_secret`. */
const SECRET_PARAMETER = /(?:key|token|secret|sig|signature|pass|passwd|password|auth|credential|credentials)(?![a-z])/i
/** The shortest name of a channel that is looked for in the words of a post: a shorter one would cut common words out of it. */
const SHORTEST_CHANNEL_NAME = 4
/** A name of a channel without its `@` is looked for as a word only when it is long or has a digit or an underscore: a plain short word is the post's own. */
const DISTINCT_NAME = /^(?:.{8,}|.*[\d_].*)$/
export const CHANNEL_MARK = '[hidden]'

/** A tag, a character that opens none, or a run of text; every character of a post belongs to one. */
const TOKEN = /<[^<>]*>|<|[^<]+/g
const TAG = /^<(\/?)([a-z][a-z0-9-]*)([^<>]*)>$/i
const HREF = /^\s+href="([^"<>]*)"\s*$/i
/** The tags a page shows: the formatting of a post, a quote and a code span; every other tag is left out with its attributes. */
const SHOWN_TAGS: ReadonlySet<string> = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  'ins',
  's',
  'strike',
  'del',
  'tg-spoiler',
  'code'
])
const QUOTE = 'blockquote'

const decoded = (text: string): string =>
  text.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
/** An address with its percent-encoding undone, so that an address inside a query is read as it is; one that is not valid is left as it was. */
const percentDecoded = (text: string): string => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}
const escaped = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const escapedAttribute = (text: string): string => escaped(text).replaceAll('"', '&quot;')
const escapedPattern = (text: string): string => text.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The words that name the channels a post went to, for the places a word of a text may be one: a name as the destination wrote it, with and
 * without its `@`, and an id. A name of a channel that the template writes into a line or a model into a footer is not told.
 */
export function channelWords(channels: readonly string[]): string[] {
  const words = channels.flatMap((channel) => {
    // A topic of a forum is a number after a slash: the chat alone is what a text may name
    const name = channel.trim().replace(/\/\d+$/, '')
    const bare = name.slice(1)
    if (name.startsWith('@')) return [name, ...(DISTINCT_NAME.test(bare) ? [bare] : [])]
    // An id is told with its `-100` and without it
    return /^-100\d+$/.test(name) ? [name, name.slice(4)] : [name]
  })
  return [...new Set(words.filter((word) => word.length >= SHORTEST_CHANNEL_NAME))].sort((a, b) => b.length - a.length)
}

/** A text of a post with what has the form of a key, an email or a handle cleaned, an address cut to its host, and the channels' words marked. */
function cleanText(text: string, channels: readonly string[]): string {
  const marked = channels.reduce(
    (cleaned, word) => cleaned.replace(new RegExp(`(?<![\\w])${escapedPattern(word)}(?![\\w])`, 'gi'), CHANNEL_MARK),
    text
  )
  return publicText(marked)
}

/**
 * The address a link of a post may keep, or nothing when the link is dropped and its text stays: a web page that is not Telegram's, with no user
 * information and no key in it. The address of an article is what the post is about, so it keeps its path and its query.
 */
export function publicLink(href: string, channels: readonly string[]): string | null {
  const url = URL.parse(decoded(href).trim())
  if (url === null || (url.protocol !== 'https:' && url.protocol !== 'http:') || url.hostname === '') return null
  if (TELEGRAM_HOST.test(url.hostname) || TELEGRAM_ANYWHERE.test(percentDecoded(decoded(href)))) return null
  if ([...url.searchParams.keys()].some((name) => SECRET_PARAMETER.test(name))) return null
  url.username = ''
  url.password = ''
  const address = url.href
  const named = channels.some((word) => address.toLowerCase().includes(word.toLowerCase()))
  return withoutKeys(address) === address && !named ? address : null
}

interface Open {
  readonly name: string
  readonly shown: boolean
}

/** The text of a post cleaned for the public, in Telegram's HTML of its own tags only; every tag it opens it closes. */
export function publicPostText(html: string, channels: readonly string[]): string {
  const stack: Open[] = []
  let out = ''
  const close = (): void => {
    const last = stack.pop()
    if (last?.shown === true) out += `</${last.name}>`
  }
  for (const { 0: token } of html.matchAll(TOKEN)) {
    if (token === '<') {
      out += '&lt;'
      continue
    }
    if (!token.startsWith('<')) {
      out += escaped(cleanText(decoded(token), channels))
      continue
    }
    const tag = TAG.exec(token)
    if (tag === null) continue
    const [, closing = '', rawName = '', attributes = ''] = tag
    const name = rawName.toLowerCase()
    if (closing === '/') {
      close()
      continue
    }
    if (name === 'a') {
      const href = HREF.exec(attributes)?.[1]
      const address = href === undefined ? null : publicLink(href, channels)
      stack.push({ name, shown: address !== null })
      if (address !== null) out += `<a href="${escapedAttribute(address)}">`
    } else if (name === QUOTE) {
      stack.push({ name, shown: true })
      out += /\bexpandable\b/i.test(attributes) ? '<blockquote expandable>' : '<blockquote>'
    } else {
      stack.push({ name, shown: SHOWN_TAGS.has(name) })
      if (SHOWN_TAGS.has(name)) out += `<${name}>`
    }
  }
  while (stack.length > 0) close()
  return out
}
