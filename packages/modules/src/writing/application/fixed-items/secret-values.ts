// Keeping the values of a bot's secrets out of everything that is written or shown (I-196): a request that holds one is sent, and an outside
// service may answer with it, or an error may quote it, in any of the forms a text can hold it in.

/** What stands where a value was hidden. */
export const HIDDEN = '••••'

/** The ways a value may be written in an address, a body or an answer: as it is, percent-encoded in either case of its digits, and escaped as JSON. */
function formsOf(value: string): string[] {
  const encoded = encodeURIComponent(value)
  const forms = [
    value,
    encoded,
    encoded.replace(/%[0-9A-F]{2}/g, (escape) => escape.toLowerCase()),
    encoded.replaceAll('%20', '+'),
    JSON.stringify(value).slice(1, -1),
    JSON.stringify(value).slice(1, -1).replaceAll('/', '\\/')
  ]
  return [...new Set(forms)].filter((form) => form !== '')
}

/** The forms of every value, the longest first, so that a value that holds another is hidden whole. */
function formsOfAll(values: readonly string[]): string[] {
  return [...new Set(values.flatMap(formsOf))].sort((a, b) => b.length - a.length)
}

/** The text with each value of `values` hidden, in any of its forms. */
export function hidden(text: string, values: readonly string[]): string {
  return formsOfAll(values).reduce((shown, form) => shown.replaceAll(form, HIDDEN), text)
}

/** Whether the text holds a value of `values`, in any of its forms. */
export function holdsAny(text: string, values: readonly string[]): boolean {
  return formsOfAll(values).some((form) => text.includes(form))
}
