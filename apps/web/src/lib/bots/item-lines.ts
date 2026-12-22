import type { FieldDraft, ItemDraft, ItemProblems, RequestDraft } from './items-draft'

// The values and the requests of a fixed item are lines of its editor: each is named by an id that stays while it is edited, moved or open

export const lineOfField = (field: FieldDraft): string => `field:${field.key}`
export const lineOfRequest = (request: RequestDraft): string => `request:${request.id}`

/** The lines of an item in the order the editor shows them: its values, then its requests. */
export const lineIdsOf = (item: ItemDraft): readonly string[] => [
  ...item.fields.map(lineOfField),
  ...item.requests.map(lineOfRequest)
]

/** The line that holds the problem at a place such as `<item>.requests.1.url`; none for a problem of the item itself or of all its values. */
function lineAt(item: ItemDraft, place: string): string | undefined {
  if (!place.startsWith(`${item.key}.`)) return undefined
  const [part, index] = place.slice(item.key.length + 1).split('.')
  const at = Number(index)
  if (part === 'fields') return item.fields[at] === undefined ? undefined : lineOfField(item.fields[at])
  if (part === 'requests') return item.requests[at] === undefined ? undefined : lineOfRequest(item.requests[at])
  return undefined
}

/** The lines of an item that hold a problem, in the order the editor shows them. */
export function linesWithProblems(item: ItemDraft, problems: ItemProblems): ReadonlySet<string> {
  const held = new Set(Object.keys(problems).flatMap((place) => lineAt(item, place) ?? []))
  return new Set(lineIdsOf(item).filter((line) => held.has(line)))
}

/**
 * The start of a request's address for its line: with no user, query or fragment, where a key may be written, and with a mark that
 * something was left out. The line shows it as wide as the page lets it.
 */
export function addressOf(url: string): string {
  const trimmed = url.trim()
  const cut = trimmed.search(/[?#]/)
  const head = cut === -1 ? trimmed : trimmed.slice(0, cut)
  const bare = head.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, '$1')
  return cut === -1 ? bare : `${bare}…`
}
