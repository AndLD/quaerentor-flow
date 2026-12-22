/**
 * What a user may write of a post's text (task 24.1): Telegram's HTML as the service itself writes it, and nothing the network could read as
 * something else than the preview showed. The text is checked as a whole: a tag it does not know, an attribute, a link to a place other than a
 * web page, a `<` or `&` that is not escaped, or tags that do not close in order are refused with their reason.
 */

/** The tags a text may hold: the formatting the template writes, a link, a code span and a quote. */
const FORMATTING_TAGS: ReadonlySet<string> = new Set([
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

/** The links a post may hold: a web page, or a Telegram address of a public name or a user (not a proxy, a login or a join). */
const LINK_SCHEME = /^(https?:\/\/\S+|tg:\/\/(resolve|user)\?\S+)$/i

const ENTITY = /^&(amp|lt|gt|quot);$/

/** A tag, a character that is not text, or a run of text; every character of a text belongs to one. */
const TOKEN = /<[^<>]*>|[<>]|&[^&;\s<>]*;?|&|[^<>&]+/g

const ATTRIBUTES = /^<a\s+href="([^"<>]*)">$/i

const decoded = (value: string): string =>
  value.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')

/** Why a text cannot be sent as it is, or nothing when it can. `quote` is whether a quote of its own may stand in it. */
export function telegramHtmlRefusal(html: string, { quote }: { readonly quote: boolean }): string | undefined {
  const open: string[] = []
  for (const [token = ''] of html.matchAll(TOKEN)) {
    if (token === '<' || token === '>') return 'a "<" or ">" that is not part of a tag must be written as &lt; or &gt;'
    if (token.startsWith('&')) {
      if (!ENTITY.test(token)) return `"${token}" is not an entity that the network reads; write & as &amp;`
      continue
    }
    if (!token.startsWith('<')) continue
    const refusal = tagRefusal(token, open, quote)
    if (refusal !== undefined) return refusal
  }
  return open.length === 0 ? undefined : `the tag <${open.at(-1) ?? ''}> is not closed`
}

/** Opens or closes a tag on the stack of the open ones; why it cannot be, or nothing. */
function tagRefusal(token: string, open: string[], quote: boolean): string | undefined {
  const closing = /^<\/([a-z][a-z-]*)>$/i.exec(token)
  if (closing !== null) {
    const name = (closing[1] ?? '').toLowerCase()
    if (open.at(-1) !== name) return `the closing tag </${name}> does not close the tag that was opened last`
    open.pop()
    return undefined
  }
  const opening = /^<([a-z][a-z-]*)(\s[^<>]*)?>$/i.exec(token)
  if (opening === null) return `"${token}" is not a tag that the network reads`
  const name = (opening[1] ?? '').toLowerCase()
  const attributes = opening[2] ?? ''
  const last = open.at(-1)
  if (last === 'code') return 'a code span holds no other formatting'
  if (name === 'a') return linkRefusal(token, open, attributes)
  if (name === 'blockquote') return quoteRefusal(open, quote, attributes)
  if (name !== 'code' && !FORMATTING_TAGS.has(name)) return `the tag <${name}> is not one that a post may hold`
  if (attributes !== '') return `the tag <${name}> takes no attribute`
  open.push(name)
  return undefined
}

function linkRefusal(token: string, open: string[], attributes: string): string | undefined {
  if (open.includes('a')) return 'a link cannot hold another link'
  const href = ATTRIBUTES.exec(token)?.[1]
  if (attributes === '' || href === undefined) return 'a link has one attribute, href, in double quotes'
  if (!LINK_SCHEME.test(decoded(href)))
    return 'a link goes to a web page (http or https) or to a Telegram name or user (tg://resolve, tg://user)'
  open.push('a')
  return undefined
}

function quoteRefusal(open: string[], quote: boolean, attributes: string): string | undefined {
  if (!quote) return 'a quote stands in the lines of the post that are not a topic'
  if (open.length > 0) return 'a quote cannot stand inside other formatting'
  if (attributes.trim() !== '' && attributes.trim() !== 'expandable') return 'a quote takes no attribute but expandable'
  open.push('blockquote')
  return undefined
}
