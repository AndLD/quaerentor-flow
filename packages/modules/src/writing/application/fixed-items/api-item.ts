import { secretNamesOfRequest } from '@quaerentor/contracts'
import type { DataRequestSpec } from '../../../search/index.js'
import type { ApiFieldSettings, ApiRequestSettings } from '../../domain/fixed-item.js'
import { valueAtPath, withRequestVariables } from '../../domain/fixed-item-values.js'
import { holdsAny } from './secret-values.js'

// How an API fixed item's requests are made and its answers read: the same for a run and for the test of the editor (12.14)

/** The JSON path of a whole answer. */
const WHOLE_ANSWER = '$'

/** The moment of the post, in the bot's time zone, that the variables of a request take their date from. */
export interface PostDate {
  readonly at: Date
  readonly timeZone: string
}

/** The values of a bot's secrets, by their names. */
export type SecretValues = Readonly<Record<string, string>>

/**
 * A request with the variables of its address, its query, its headers and its body replaced: the post's date, and each secret by its value, which
 * goes in by the rule of its place: escaped in an address and in a query, as it is in a header and in a body (I-196).
 */
export function dataRequestOf(
  request: ApiRequestSettings,
  { at, timeZone }: PostDate,
  secrets: SecretValues
): DataRequestSpec {
  const fill = (text: string, encode?: (value: string) => string): string =>
    withRequestVariables(text, at, timeZone, secrets, encode)
  const url = new URL(fill(request.url, encodeURIComponent))
  // The host and the credentials are named by the logs and the admin area: no value may be in them, however the address was written
  if (holdsAny(`${url.hostname}\n${url.username}\n${url.password}`, Object.values(secrets))) {
    throw new Error('a secret stands in the host of the address')
  }
  for (const [name, value] of Object.entries(request.query)) url.searchParams.set(name, fill(value))
  const keys = secretNamesOfRequest(request).flatMap((name) => (secrets[name] === undefined ? [] : [secrets[name]]))
  return {
    method: request.method,
    url: url.toString(),
    ...(keys.length > 0 && { keys }),
    headers: Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name, fill(value)])),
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
