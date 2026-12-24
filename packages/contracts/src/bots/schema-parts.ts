import { z } from 'zod'

// The parts the schemas of a bot's configuration share: the rules of 0.1.0's owner-edited files.

export const text = z.string().trim().min(1, 'must not be empty')

export const id = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, 'must be lower-case letters, digits and hyphens, starting with a letter')

export const positiveWhole = z.number().int('must be a whole number').positive('must be more than 0')

export const domain = z.string().regex(
  // The last label is letters, or an internationalized one as it is written (`xn--j1amh` for .укр): never a number, as an address is
  /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:[a-z]{2,}|xn--[a-z0-9-]*[a-z0-9])$/,
  'must be a domain in lower case, such as example.com, with no scheme or path'
)

/** A whole ending of addresses, written with its dot, such as `.ru`; one that is not Latin as it is written (`.xn--p1ai` for .рф). */
export const ending = z
  .string()
  .regex(
    /^\.(?:[a-z]{2,}|xn--[a-z0-9-]*[a-z0-9])$/,
    'must be an ending of addresses in lower case with its dot, such as .ru'
  )

/** What a user blocks by hand (I-94): a domain, which takes its subdomains, or a whole ending. */
export const blockedSite = z.union([domain, ending])

/** Adds an issue for each value of `values` that appears before, at the path of that value. */
export function refuseRepeats(
  values: readonly string[],
  path: (index: number) => PropertyKey[],
  context: z.RefinementCtx,
  what = 'id'
): void {
  values.forEach((value, index) => {
    if (values.indexOf(value) !== index) {
      context.addIssue({ code: 'custom', path: path(index), message: `repeats the ${what} "${value}"` })
    }
  })
}

/** The tokens of a date's format, longest first so that `yyyy` is not read as two `yy`. */
const DATE_TOKEN = /yyyy|yy|MM|dd/g
const VARIABLE = /\{([^{}]*)\}/g

/** Whether a date's format has a token, so that it writes something of the date. */
export function isDateFormat(format: string): boolean {
  return format.match(DATE_TOKEN) !== null
}

/** Adds an issue for each variable of a text that is not `{date:<format>}` with a format of at least one token. */
export function variablesAreDates(value: string, context: z.RefinementCtx): void {
  for (const match of value.matchAll(VARIABLE)) {
    const date = /^date:(.*)$/.exec(String(match[1]))
    if (date === null || !isDateFormat(String(date[1]))) {
      context.addIssue({
        code: 'custom',
        message: `has ${match[0]}; a variable is {date:<format>} of yyyy, yy, MM and dd`
      })
    }
  }
}

/** The text with each `{date:<format>}` replaced by an example date, to check what the text becomes. */
export function withDatesOfExample(value: string): string {
  return value.replace(VARIABLE, (_variable, inside: string) =>
    inside.replace(/^date:/, '').replace(DATE_TOKEN, (token) => '2'.repeat(token.length))
  )
}

/** The names that a fixed item's text holds (`{name}`), in order. */
export function fieldNamesOf(value: string): string[] {
  return [...value.matchAll(VARIABLE)].map((match) => String(match[1]))
}
