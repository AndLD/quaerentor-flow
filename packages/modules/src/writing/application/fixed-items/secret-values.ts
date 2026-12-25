// Keeping the values of a bot's secrets out of everything that is written or shown (I-196): a request that holds one is sent, and an outside
// service may answer with it, or an error may quote it, in any of the forms a text can hold it in.

/** What stands where a value was hidden. */
export const HIDDEN = '••••'

/** The characters that `encodeURIComponent` leaves and the form encoding of a query (`URLSearchParams`) writes as escapes. */
const FORM_ESCAPED = /[!'()~]/g

const HTML_ENTITIES: Readonly<Record<string, readonly string[]>> = {
  '&': ['&amp;', '&#38;', '&#x26;'],
  '<': ['&lt;', '&#60;', '&#x3c;'],
  '>': ['&gt;', '&#62;', '&#x3e;'],
  '"': ['&quot;', '&#34;', '&#x22;'],
  "'": ['&#39;', '&#x27;', '&apos;']
}

/** The value as JSON writes it with every character that has an escape written by it (`\u0026`). */
const unicodeEscaped = (value: string): string =>
  Array.from(value)
    .map((char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`)
    .join('')

/** The value as HTML writes it, each character that has an entity written by the first of them. */
const htmlEscaped = (value: string, pick: number): string =>
  Array.from(value)
    .map((char) => HTML_ENTITIES[char]?.[pick] ?? char)
    .join('')

/**
 * The ways a value may be written in an address, a body, an answer or an error: as it is, percent-encoded, in a form's encoding, escaped as JSON
 * (by name and by code), and as HTML; matched without regard to case, since a host is lower-cased and a hex digit may be either.
 */
function formsOf(value: string): string[] {
  const encoded = encodeURIComponent(value)
  const json = JSON.stringify(value).slice(1, -1)
  const form = encoded
    .replace(FORM_ESCAPED, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
    .replaceAll('%20', '+')
  const forms = [
    value,
    encoded,
    form,
    json,
    json.replaceAll('/', '\\/'),
    unicodeEscaped(value),
    htmlEscaped(value, 0),
    htmlEscaped(value, 1),
    htmlEscaped(value, 2)
  ]
  return [...new Set(forms)].filter((one) => one !== '')
}

const escapedForPattern = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** One pattern for every form of every value, the longest first, so that a value that holds another is hidden whole. */
function patternOf(values: readonly string[]): RegExp | undefined {
  const forms = [...new Set(values.flatMap(formsOf))].sort((a, b) => b.length - a.length)
  return forms.length === 0 ? undefined : new RegExp(forms.map(escapedForPattern).join('|'), 'gi')
}

/** The text with each value of `values` hidden, in any of its forms. */
export function hidden(text: string, values: readonly string[]): string {
  const pattern = patternOf(values)
  return pattern === undefined ? text : text.replace(pattern, HIDDEN)
}

/** Whether the text holds a value of `values`, in any of its forms. */
export function holdsAny(text: string, values: readonly string[]): boolean {
  const pattern = patternOf(values)
  return pattern !== undefined && pattern.test(text)
}
