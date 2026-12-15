import { DomainRuleViolation, type PostBlock, PostBlockKind } from '@quaerentor/kernel'

/** The most characters of a Telegram text message, counted after its HTML entities are parsed. */
export const TELEGRAM_MESSAGE_LIMIT = 4096

/**
 * The most formatting entities of a Telegram message (I-12): more are refused with `ENTITIES_TOO_LONG`. The Bot API states no number; TDLib, on
 * which the Bot API server runs, holds `MAX_USER_ENTITY_COUNT = 100` as the server-side limit (`td/telegram/MessageEntity.cpp`).
 */
export const TELEGRAM_ENTITY_LIMIT = 100

/**
 * The most formatting size of a message (I-13): the UTF-8 bytes of its links' addresses plus `ENTITY_FORMATTING_BYTES` for each formatting
 * entity. Telegram refused a message whose formatting data passed about 10,000 bytes with `ENTITIES_TOO_LONG` (measured against the Bot API on
 * 2026-12-05: each link its address and about 16 to 20 bytes more; the visible text does not count); 8,000 is 20% under it, for a limit Telegram
 * does not document.
 */
export const TELEGRAM_FORMATTING_LIMIT = 8000

/** What each formatting entity adds to the formatting size of a message (I-13): its position and length as Telegram stores it, at most. */
export const ENTITY_FORMATTING_BYTES = 20

/** The tags of a topic's collapsed quote. */
export const QUOTE_OPEN = '<blockquote expandable>'
export const QUOTE_CLOSE = '</blockquote>'

/** What separates two blocks of a post: an empty line, except between two topics, where the next heading starts its own line (I-18). */
const BLOCK_SEPARATOR = '\n\n'
const TOPIC_SEPARATOR = '\n'

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"' }

/** A text of Telegram's HTML with its entities decoded. */
const decoded = (html: string): string =>
  html.replaceAll(/&(amp|lt|gt|quot);/g, (_match, name: string) => ENTITIES[name] ?? '')

/** The characters Telegram counts in a text written in its HTML: the tags are not counted, and an entity is one character. */
export function visibleLength(html: string): number {
  return Array.from(decoded(html.replaceAll(/<[^>]*>/g, ''))).length
}

/** The tags of the entities Telegram cuts into pieces where another entity starts or ends inside them (TDLib's splittable entities). */
const SPLITTABLE_TAGS: ReadonlySet<string> = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  'ins',
  's',
  'strike',
  'del',
  'tg-spoiler'
])

const TAG = /<(\/?)([a-z][a-z-]*)([^>]*)>/gi

/**
 * The formatting entities Telegram makes of a text written in its HTML, at most: one for each pair of tags (a link, a quote and a code
 * included), and one more for each start or end of another entity inside a bold, italic, underline, strikethrough or spoiler, where Telegram
 * cuts it into pieces. The text's tags are balanced, as the renderer writes them.
 */
export function entityCount(html: string): number {
  const open: boolean[] = []
  let count = 0
  const cutOpenSplittables = (): void => {
    count += open.filter(Boolean).length
  }
  for (const [, closing, name = '', attributes = ''] of html.matchAll(TAG)) {
    const tag = name.toLowerCase()
    if (closing === '/') {
      open.pop()
      cutOpenSplittables()
    } else {
      cutOpenSplittables()
      count += 1
      open.push(SPLITTABLE_TAGS.has(tag) || (tag === 'span' && attributes.includes('tg-spoiler')))
    }
  }
  return count
}

const UTF8 = new TextEncoder()
const LINK_ADDRESS = /<a\s[^>]*?href="([^"]*)"[^>]*>/gi

/**
 * The formatting size of a text written in Telegram's HTML (I-13): the UTF-8 bytes of the addresses of its links, their HTML entities decoded,
 * plus `ENTITY_FORMATTING_BYTES` for each formatting entity as `entityCount` counts them.
 */
export function formattingSize(html: string): number {
  let bytes = 0
  for (const [, href = ''] of html.matchAll(LINK_ADDRESS)) {
    bytes += UTF8.encode(decoded(href)).length
  }
  return bytes + ENTITY_FORMATTING_BYTES * entityCount(html)
}

/** The limits of one message: its visible characters, its formatting entities and its formatting size. */
export interface MessageLimits {
  readonly characters: number
  readonly entities: number
  readonly formatting: number
}

/** The size of a text against the limits of a message. */
type Size = MessageLimits

const sizeOf = (html: string): Size => ({
  characters: visibleLength(html),
  entities: entityCount(html),
  formatting: formattingSize(html)
})

/** Whether a text of the given size fits in a room. */
const within = (size: Size, room: MessageLimits): boolean =>
  size.characters <= room.characters && size.entities <= room.entities && size.formatting <= room.formatting

/** Whether a text fits in one message. */
function fits(html: string, limits: MessageLimits): boolean {
  return within(sizeOf(html), limits)
}

/** The text of a block as one message shows it: a topic's heading, then its lines in a collapsed quote. */
export function blockText(block: PostBlock): string {
  return block.kind === PostBlockKind.Lines
    ? block.lines.join('\n')
    : `${block.heading}\n${QUOTE_OPEN}${block.lines.join('\n')}${QUOTE_CLOSE}`
}

/**
 * Splits the blocks of a rendered post into the texts of messages sent in a row (tasks 4.4, 6.10, I-12, I-13, I-18): the blocks go in order, an
 * empty line between two that are not both topics, and a message ends after a whole block when the next would take it over `limit` characters, `entityLimit` formatting
 * entities or `formattingLimit` of formatting size. A block over a limit on its own starts a message and is split between its lines (between news items), never inside one; a topic's
 * quote is then closed at the end of a message and opened again in the next, so no message cuts a quote or a tag. Throws a `DomainRuleViolation` for one line over a limit.
 */
export function splitPost(
  blocks: readonly PostBlock[],
  limit: number = TELEGRAM_MESSAGE_LIMIT,
  entityLimit: number = TELEGRAM_ENTITY_LIMIT,
  formattingLimit: number = TELEGRAM_FORMATTING_LIMIT
): string[] {
  const limits: MessageLimits = { characters: limit, entities: entityLimit, formatting: formattingLimit }
  const messages: string[] = []
  let current = ''
  let last: PostBlockKind | undefined
  for (const block of blocks) {
    for (const chunk of chunksOf(block, limits)) {
      if (chunk.trim() === '') {
        continue
      }
      const separator = last === PostBlockKind.Quote && block.kind === last ? TOPIC_SEPARATOR : BLOCK_SEPARATOR
      if (current !== '' && fits(current + separator + chunk, limits)) {
        current += separator + chunk
      } else {
        if (current !== '') {
          messages.push(current)
        }
        current = chunk
      }
      last = block.kind
    }
  }
  if (current !== '') {
    messages.push(current)
  }
  return messages
}

/** The block as one text when it fits in a message, else as the texts of the messages it is split into. */
function chunksOf(block: PostBlock, limits: MessageLimits): string[] {
  const whole = blockText(block)
  if (fits(whole, limits)) {
    return [whole]
  }
  if (block.kind === PostBlockKind.Lines) {
    return packLines(block.lines, limits, limits).map((lines) => lines.join('\n'))
  }
  // A part of a quote takes the quote's entity, and the first part also the heading and its line break
  const quote = sizeOf(QUOTE_OPEN + QUOTE_CLOSE)
  const heading = sizeOf(block.heading)
  const rest: MessageLimits = {
    characters: limits.characters,
    entities: limits.entities - quote.entities,
    formatting: limits.formatting - quote.formatting
  }
  const first: MessageLimits = {
    characters: limits.characters - heading.characters - 1,
    entities: rest.entities - heading.entities,
    formatting: rest.formatting - heading.formatting
  }
  return packLines(block.lines, first, rest).map(
    (lines, index) => `${index === 0 ? `${block.heading}\n` : ''}${QUOTE_OPEN}${lines.join('\n')}${QUOTE_CLOSE}`
  )
}

/**
 * Packs lines in order into groups within `first` for the first group and `rest` for the others, joined by line breaks; the lines are
 * whole texts (their tags balanced), so the characters, the entities and the formatting size of a group are the sums of its lines'.
 */
function packLines(lines: readonly string[], first: MessageLimits, rest: MessageLimits): string[][] {
  const groups: string[][] = []
  let group: string[] = []
  const empty: Size = { characters: 0, entities: 0, formatting: 0 }
  let used: Size = empty
  const roomOf = (index: number): MessageLimits => (index === 0 ? first : rest)
  const joinedTo = (size: Size): Size => ({
    characters: used.characters + 1 + size.characters,
    entities: used.entities + size.entities,
    formatting: used.formatting + size.formatting
  })
  for (const line of lines) {
    const size = sizeOf(line)
    if (group.length > 0 && !within(joinedTo(size), roomOf(groups.length))) {
      groups.push(group)
      group = []
      used = empty
    }
    const room = roomOf(groups.length)
    if (!within(size, room)) {
      throw new DomainRuleViolation(
        `a line of the post has ${String(size.characters)} characters, ${String(size.entities)} formatting entities and a formatting size of ${String(size.formatting)}, over the limit of ${String(room.characters)}, ${String(room.entities)} and ${String(room.formatting)}`
      )
    }
    used = group.length === 0 ? size : joinedTo(size)
    group.push(line)
  }
  groups.push(group)
  return groups
}
