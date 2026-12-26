import type { SiteTexts } from '@quaerentor/contracts'
import type { Locale } from '@/i18n/locales'

const PLACEHOLDER = /\{(\w+)\}/g

const placeholdersOf = (text: string): ReadonlySet<string> =>
  new Set([...text.matchAll(PLACEHOLDER)].flatMap((found) => (found[1] === undefined ? [] : [found[1]])))

const isNode = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The node with the text set at the path, copied along the path only; the node itself when the path leads to no text of it, or the text holds a placeholder the shipped one has not. */
function setAt(node: Record<string, unknown>, path: readonly string[], text: string): Record<string, unknown> {
  const [head, ...rest] = path
  if (head === undefined || !Object.hasOwn(node, head)) return node
  const child = node[head]
  if (rest.length === 0) {
    if (typeof child !== 'string') return node
    const known = placeholdersOf(child)
    return [...placeholdersOf(text)].every((name) => known.has(name)) ? { ...node, [head]: text } : node
  }
  if (!isNode(child)) return node
  const changed = setAt(child, rest, text)
  return changed === child ? node : { ...node, [head]: changed }
}

/**
 * The messages with the texts that an admin set (task 14.10) in the place of the shipped ones, for a language. A text goes in only where a
 * shipped text of that key exists, and only with the placeholders of the shipped one: an override cannot make a message that fails to format,
 * add a key, or reach anything but a text. The messages given are not changed.
 */
export function withSiteTexts<T extends object>(messages: T, texts: SiteTexts, locale: Locale): T {
  let result: Record<string, unknown> = messages as Record<string, unknown>
  for (const [key, text] of Object.entries(texts)) {
    // An override is of its own language only: the shipped text of a language with none is that language's, never another language's override
    const set = (text as Readonly<Partial<Record<Locale, string>>>)[locale]
    if (set !== undefined) result = setAt(result, key.split('.'), set)
  }
  return result as T
}

/** Every text of the messages that an admin may set, by key: the strings under a prefix of the messages, `Landing.how.title` and the like. */
export function textsOf(messages: object, prefixes: readonly string[]): ReadonlyMap<string, string> {
  const found = new Map<string, string>()
  const walk = (node: unknown, path: string): void => {
    if (typeof node === 'string') {
      if (prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}.`))) found.set(path, node)
      return
    }
    if (isNode(node))
      for (const [name, child] of Object.entries(node)) walk(child, path === '' ? name : `${path}.${name}`)
  }
  walk(messages, '')
  return found
}
