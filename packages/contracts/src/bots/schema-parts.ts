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

/** The name of a secret of a bot's data requests (I-196): letters, digits and underscores, starting with a letter. */
export const SECRET_NAME =
  /^(?!(?:constructor|prototype|toString|valueOf|hasOwnProperty|isPrototypeOf|propertyIsEnumerable|toLocaleString)$)[A-Za-z][A-Za-z0-9_]{0,39}$/
/** The most secrets one bot keeps. */
export const MAX_REQUEST_SECRETS = 20

const SECRET_VARIABLE = /^secret:(.*)$/
const DATE_VARIABLE = /^date:(.*)$/

/** Whether a date's format has a token, so that it writes something of the date. */
export function isDateFormat(format: string): boolean {
  return format.match(DATE_TOKEN) !== null
}

/** Adds an issue for each variable of a text that is not `{date:<format>}` with a format of at least one token. */
export function variablesAreDates(value: string, context: z.RefinementCtx): void {
  for (const match of value.matchAll(VARIABLE)) {
    const date = DATE_VARIABLE.exec(String(match[1]))
    if (date === null || !isDateFormat(String(date[1]))) {
      context.addIssue({
        code: 'custom',
        message: `has ${match[0]}; a variable is {date:<format>} of yyyy, yy, MM and dd`
      })
    }
  }
}

/** Adds an issue for each variable of a text that is neither such a date nor `{secret:NAME}` (a part of a data request, I-196). */
export function variablesAreKnown(value: string, context: z.RefinementCtx): void {
  for (const match of value.matchAll(VARIABLE)) {
    const inside = String(match[1])
    const date = DATE_VARIABLE.exec(inside)
    const secret = SECRET_VARIABLE.exec(inside)
    const known = secret === null ? date !== null && isDateFormat(String(date[1])) : SECRET_NAME.test(String(secret[1]))
    if (!known) {
      context.addIssue({
        code: 'custom',
        message: `has ${match[0]}; a variable is {date:<format>} of yyyy, yy, MM and dd, or {secret:NAME} of a secret of the bot`
      })
    }
  }
}

/** The names of the secrets that a text uses (`{secret:NAME}`), each once, in order of first use. */
export function secretNamesOf(value: string): string[] {
  const names = [...value.matchAll(VARIABLE)].flatMap((match) => {
    const name = SECRET_VARIABLE.exec(String(match[1]))?.[1]
    return name !== undefined && SECRET_NAME.test(name) ? [name] : []
  })
  return [...new Set(names)]
}

/** The text with each `{date:<format>}` replaced by an example date and each `{secret:NAME}` by a letter, to check what the text becomes. */
export function withDatesOfExample(value: string): string {
  return value.replace(VARIABLE, (_variable, inside: string) =>
    SECRET_VARIABLE.test(inside)
      ? 'x'
      : inside.replace(/^date:/, '').replace(DATE_TOKEN, (token) => '2'.repeat(token.length))
  )
}

/** The names that a fixed item's text holds (`{name}`), in order. */
export function fieldNamesOf(value: string): string[] {
  return [...value.matchAll(VARIABLE)].map((match) => String(match[1]))
}
