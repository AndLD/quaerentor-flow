/** The source an RSS item names (`<source url="…">name</source>`), as Google News gives the outlet of each item. */
export interface RssItemSource {
  readonly url: string
  readonly name: string
}

/** The fields of an item of an RSS 2.0 feed (or an entry of an Atom feed, read into the same fields) that the sources read, as text with the entities decoded; a field the item lacks is absent. */
export interface RssItem {
  readonly title?: string
  readonly link?: string
  readonly pubDate?: string
  readonly description?: string
  readonly source?: RssItemSource
}

/** The text is not a feed (RSS 2.0, or Atom where one is read too): a page of another kind, or a feed cut short. */
export class NotAFeed extends Error {
  constructor(reason: string) {
    super(`not a feed: ${reason}`)
    this.name = 'NotAFeed'
  }
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0'
}
const ENTITY = /&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi
const CDATA = /<!\[CDATA\[([\s\S]*?)\]\]>/
const ITEM = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/g
const ENTRY = /<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/g
const ATOM_LINK = /<link(\s[^>]*?)\/?>/g

/** The text of a group of a match, empty when the group took part in no match. */
function groupOf(match: RegExpMatchArray, index: number): string {
  return match[index] ?? ''
}

/** The text of an element's content: its CDATA sections as they are, the entities of the rest decoded, the ends trimmed. */
function textOf(content: string): string {
  // The parts split by the sections alternate: text to decode, then the content of a section
  return content
    .split(CDATA)
    .map((part, index) => (index % 2 === 0 ? decodeEntities(part) : part))
    .join('')
    .trim()
}

function decodeEntities(text: string): string {
  return text.replace(ENTITY, (entity: string, decimal?: string, hex?: string, name?: string) => {
    if (name !== undefined) {
      return NAMED_ENTITIES[name.toLowerCase()] ?? entity
    }
    return String.fromCodePoint(hex === undefined ? Number(decimal) : Number.parseInt(hex, 16))
  })
}

/** The first element `name` of `xml` (not one with a prefix, such as `media:title`): its attributes and its content. */
function elementOf(xml: string, name: string): { attributes: string; content: string } | undefined {
  const match = new RegExp(`<${name}(\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml)
  return match === null ? undefined : { attributes: groupOf(match, 1), content: groupOf(match, 2) }
}

function attributeOf(attributes: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`).exec(attributes)
  return match === null ? undefined : decodeEntities(groupOf(match, 2))
}

function itemOf(xml: string): RssItem {
  const text = (name: string): string | undefined => {
    const element = elementOf(xml, name)
    return element === undefined ? undefined : textOf(element.content)
  }
  const [title, link, pubDate, description] = [text('title'), text('link'), text('pubDate'), text('description')]
  const source = elementOf(xml, 'source')
  const sourceUrl = source === undefined ? undefined : attributeOf(source.attributes, 'url')
  return {
    ...(title !== undefined && { title }),
    ...(link !== undefined && { link }),
    ...(pubDate !== undefined && { pubDate }),
    ...(description !== undefined && { description }),
    ...(source !== undefined && sourceUrl !== undefined && { source: { url: sourceUrl, name: textOf(source.content) } })
  }
}

/**
 * The text without what may follow the end of a feed (I-30): white space and comments, as a cache plugin of a site adds. A comment that is
 * cut short stays, so such a text does not end as a feed does.
 */
function withoutTrailingComments(xml: string): string {
  let text = xml.trimEnd()
  while (text.endsWith('-->')) {
    const start = text.lastIndexOf('<!--')
    if (start < 0) {
      break
    }
    text = text.slice(0, start).trimEnd()
  }
  return text
}

/**
 * The items of an RSS 2.0 feed, in its order. Reads only the fields that `RssItem` names, so a feed's other elements do not matter. Throws
 * `NotAFeed` for a text that is not an RSS feed (an HTML page, or an Atom feed) or one that ends before its channel does.
 */
export function rssItemsOf(xml: string): RssItem[] {
  if (!/<rss[\s>]/.test(xml)) {
    throw new NotAFeed('it has no <rss> element')
  }
  const feed = withoutTrailingComments(xml)
  if (!/<\/channel>\s*<\/rss>$/.test(feed)) {
    throw new NotAFeed('it ends before its channel does')
  }
  return [...feed.matchAll(ITEM)].map((match) => itemOf(groupOf(match, 1)))
}

/** The address of an Atom entry: its `<link>` of `rel="alternate"`, or one with no `rel`. */
function atomLinkOf(xml: string): string | undefined {
  for (const match of xml.matchAll(ATOM_LINK)) {
    const attributes = groupOf(match, 1)
    const rel = attributeOf(attributes, 'rel')
    const href = attributeOf(attributes, 'href')
    if (href !== undefined && (rel === undefined || rel === 'alternate')) {
      return href.trim()
    }
  }
  return undefined
}

function entryOf(xml: string): RssItem {
  const text = (name: string): string | undefined => {
    const element = elementOf(xml, name)
    return element === undefined ? undefined : textOf(element.content)
  }
  const [title, link, pubDate, description] = [
    text('title'),
    atomLinkOf(xml),
    text('published') ?? text('updated'),
    text('summary') ?? text('content')
  ]
  return {
    ...(title !== undefined && { title }),
    ...(link !== undefined && { link }),
    ...(pubDate !== undefined && { pubDate }),
    ...(description !== undefined && { description })
  }
}

/**
 * The items of a feed that is RSS 2.0 or Atom (task 8.3: the outlets' own feeds are either), in its order; an Atom entry gives its link
 * (`rel="alternate"`), its time of publication (else of update) and its summary (else its content) as the fields of an RSS item. Throws
 * `NotAFeed` for a text that is neither, or one cut short.
 */
export function feedItemsOf(xml: string): RssItem[] {
  if (/<rss[\s>]/.test(xml)) {
    return rssItemsOf(xml)
  }
  if (!/<feed[\s>]/.test(xml)) {
    throw new NotAFeed('it has no <rss> or <feed> element')
  }
  const feed = withoutTrailingComments(xml)
  if (!feed.endsWith('</feed>')) {
    throw new NotAFeed('it ends before its feed does')
  }
  return [...feed.matchAll(ENTRY)].map((match) => entryOf(groupOf(match, 1)))
}
