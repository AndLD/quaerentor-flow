import type { DataRequestSpec } from '../../../search/index.js'
import type { ApiFieldSettings, ApiRequestSettings } from '../../domain/fixed-item.js'
import { valueAtPath, withVariables } from '../../domain/fixed-item-values.js'

// How an API fixed item's requests are made and its answers read: the same for a run and for the test of the editor (12.14)

/** The JSON path of a whole answer. */
const WHOLE_ANSWER = '$'

/** The moment of the post, in the bot's time zone, that the variables of a request take their date from. */
export interface PostDate {
  readonly at: Date
  readonly timeZone: string
}

/** A request with the variables of its address, its query and its body replaced by the post's date, and its secret headers added. */
export function dataRequestOf(
  request: ApiRequestSettings,
  { at, timeZone }: PostDate,
  secrets: Readonly<Record<string, string>>
): DataRequestSpec {
  const fill = (text: string, encode?: (value: string) => string): string => withVariables(text, at, timeZone, encode)
  const url = new URL(fill(request.url, encodeURIComponent))
  for (const [name, value] of Object.entries(request.query)) url.searchParams.set(name, fill(value))
  return {
    method: request.method,
    url: url.toString(),
    headers: { ...request.headers, ...secrets },
    ...(request.body !== undefined && {
      body: Object.fromEntries(Object.entries(request.body).map(([name, value]) => [name, fill(value)]))
    })
  }
}

/** Where a field's value is in its answer. */
export const placeOf = (field: ApiFieldSettings): string => field.selector ?? field.path ?? WHOLE_ANSWER

/** What an answer holds at a field's selector or JSON path, or nothing; `notJson` when a path reads an answer that is not JSON. */
export function rawValueOf(
  field: ApiFieldSettings,
  body: string,
  textAt: (html: string, selector: string) => string | undefined
): { readonly value: unknown } | { readonly notJson: true } {
  if (field.selector !== undefined) return { value: textAt(body, field.selector) }
  let answer: unknown
  try {
    answer = JSON.parse(body) as unknown
  } catch {
    return { notJson: true }
  }
  return { value: valueAtPath(answer, placeOf(field)) }
}
