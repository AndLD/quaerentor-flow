import { FieldType, type FieldSettings } from './fixed-item.js'
import type { HighlightKind, TextSegment } from './post-writing.js'

/** A variable of a fixed item's address, query, body or link: `{date:<format>}`, the post's date in the bot's time zone by the format's tokens. */
const VARIABLE = /\{date:([^{}]*)\}/g
/** A variable of a data request that is a secret of its bot, `{secret:NAME}` (I-196). */
const REQUEST_VARIABLE = /\{(?:date:([^{}]*)|secret:([^{}]*))\}/g
/** The tokens of a date's format, longest first so that `yyyy` is not read as two `yy`. */
const DATE_TOKEN = /yyyy|yy|MM|dd/g

/** A date as its year, month and day, each written with its leading zeros. */
interface DateParts {
  readonly year: string
  readonly month: string
  readonly day: string
}

/** The date of `at` in a time zone. */
function dateOf(at: Date, timeZone: string): DateParts {
  const format = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const parts = Object.fromEntries(format.formatToParts(at).map((part) => [part.type, part.value]))
  return { year: parts['year'] ?? '', month: parts['month'] ?? '', day: parts['day'] ?? '' }
}

/** A date written by a format of the tokens `yyyy`, `yy`, `MM` and `dd`; the rest of the format is kept. */
function formatDate(date: DateParts, format: string): string {
  return format.replace(DATE_TOKEN, (token) => {
    switch (token) {
      case 'yyyy':
        return date.year
      case 'yy':
        return date.year.slice(-2)
      case 'MM':
        return date.month
      default:
        return date.day
    }
  })
}

/** Whether a date's format has a token, so that it writes something of the date. */
export function isDateFormat(format: string): boolean {
  return format.match(DATE_TOKEN) !== null
}

/** The variables of a text that are not a date with a format of at least one token, as written; empty when every one is. */
export function badVariablesOf(text: string): string[] {
  const placeholders = [...text.matchAll(/\{([^{}]*)\}/g)]
  return placeholders
    .filter((match) => {
      const date = /^date:(.*)$/.exec(match[1] ?? '')
      return date === null || !isDateFormat(date[1] ?? '')
    })
    .map((match) => match[0])
}

/** The text with each `{date:<format>}` replaced by the date of `at` in the bot's time zone, passed through `encode` (an address's escaping). */
export function withVariables(
  text: string,
  at: Date,
  timeZone: string,
  encode: (value: string) => string = (value) => value
): string {
  const date = dateOf(at, timeZone)
  return text.replace(VARIABLE, (_variable, format: string) => encode(formatDate(date, format)))
}

/**
 * The text of a data request's part with each `{date:<format>}` replaced as above and each `{secret:NAME}` by its value, both passed through
 * `encode` (an address's escaping). A name that `secrets` has no value for is left as written: the caller has told the user before. The text
 * is read once, so a value that holds a variable is not replaced again.
 */
export function withRequestVariables(
  text: string,
  at: Date,
  timeZone: string,
  secrets: Readonly<Record<string, string>>,
  encode: (value: string) => string = (value) => value
): string {
  const date = dateOf(at, timeZone)
  return text.replace(REQUEST_VARIABLE, (variable, format: string | undefined, name: string | undefined) => {
    if (format !== undefined) return encode(formatDate(date, format))
    const value = name === undefined ? undefined : secrets[name]
    return value === undefined ? variable : encode(value)
  })
}

/** One step of a JSON path: a member of an object, or an element of an array. */
type PathStep = { readonly member: string } | { readonly index: number }

const STEP = /^(?:\.([A-Za-z_$][\w$]*)|\[(\d+)\]|\['([^'\\]*)'\]|\["([^"\\]*)"\])/

/** The steps of a JSON path of the subset the fixed items use (`$`, `.name`, `[0]`, `['name']`); undefined for any other path. */
export function pathStepsOf(path: string): PathStep[] | undefined {
  if (!path.startsWith('$')) {
    return undefined
  }
  const steps: PathStep[] = []
  let rest = path.slice(1)
  while (rest.length > 0) {
    const match = STEP.exec(rest)
    if (match === null) {
      return undefined
    }
    const [whole, name, index, single, double] = match
    steps.push(index === undefined ? { member: name ?? single ?? double ?? '' } : { index: Number(index) })
    rest = rest.slice(whole.length)
  }
  return steps
}

/** The value at a JSON path of an answer; undefined when the path is not valid or leads nowhere. */
export function valueAtPath(answer: unknown, path: string): unknown {
  const steps = pathStepsOf(path)
  if (steps === undefined) {
    return undefined
  }
  let value: unknown = answer
  for (const step of steps) {
    if ('index' in step) {
      value = Array.isArray(value) ? (value as unknown[])[step.index] : undefined
    } else {
      value =
        typeof value === 'object' && value !== null && !Array.isArray(value) && Object.hasOwn(value, step.member)
          ? (value as Record<string, unknown>)[step.member]
          : undefined
    }
    if (value === undefined) {
      return undefined
    }
  }
  return value
}

/** A field's value as the post shows it, or why it failed its check. */
export type CheckedValue = { readonly text: string } | { readonly problem: string }

const NUMBER_TEXT = /^-?\d+(?:[.,]\d+)?$/
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/
const DOTTED_DATE = /^(\d{2})\.(\d{2})\.(\d{4})$/

/**
 * The value of a field checked and formatted (task 8.6): a number (a JSON number, or a text of one) within its range, with its decimals and
 * its comma; a text of at most its length; a date (`yyyy-MM-dd`, with a time or not, or `dd.MM.yyyy`) that exists, by its format.
 */
export function checkedValue(raw: unknown, field: FieldSettings): CheckedValue {
  switch (field.type) {
    case FieldType.Number:
      return checkedNumber(raw, field.min, field.max, field.decimals, field.decimalComma)
    case FieldType.Text:
      return checkedText(raw, field.maxLength)
    case FieldType.Date:
      return checkedDate(raw, field.format)
  }
}

function checkedNumber(
  raw: unknown,
  min: number | undefined,
  max: number | undefined,
  decimals: number | undefined,
  decimalComma: boolean
): CheckedValue {
  const value =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && NUMBER_TEXT.test(raw.trim())
        ? Number(raw.trim().replace(',', '.'))
        : NaN
  if (!Number.isFinite(value)) {
    return { problem: `${describe(raw)} is not a number` }
  }
  if ((min !== undefined && value < min) || (max !== undefined && value > max)) {
    return { problem: `${String(value)} is out of its range ${String(min ?? '…')}–${String(max ?? '…')}` }
  }
  const written = decimals === undefined ? String(value) : value.toFixed(decimals)
  return { text: decimalComma ? written.replace('.', ',') : written }
}

function checkedText(raw: unknown, maxLength: number | undefined): CheckedValue {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return { problem: `${describe(raw)} is not a text` }
  }
  const text = raw.trim()
  if (maxLength !== undefined && text.length > maxLength) {
    return { problem: `the text has ${String(text.length)} characters, more than ${String(maxLength)}` }
  }
  return { text }
}

function checkedDate(raw: unknown, format: string): CheckedValue {
  const text = typeof raw === 'string' ? raw.trim() : ''
  const iso = ISO_DATE.exec(text)
  const dotted = DOTTED_DATE.exec(text)
  const [year, month, day] =
    iso !== null ? [iso[1], iso[2], iso[3]] : dotted !== null ? [dotted[3], dotted[2], dotted[1]] : []
  if (year === undefined || month === undefined || day === undefined || !exists(year, month, day)) {
    return { problem: `${describe(raw)} is not a date` }
  }
  return { text: formatDate({ year, month, day }, format) }
}

function exists(year: string, month: string, day: string): boolean {
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  return date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day)
}

/** A short description of a value for the reason of a failure. */
function describe(raw: unknown): string {
  return raw === undefined ? 'nothing' : JSON.stringify(raw).slice(0, 40)
}

/** A field's value for the item's text: as the post shows it, with its highlight. */
export interface FieldValue {
  readonly text: string
  readonly highlight?: HighlightKind
}

/** The names of the fields that a fixed item's text holds (`{name}`), in order. */
export function fieldNamesOf(text: string): string[] {
  return [...text.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1] ?? '')
}

/** The item's text with each `{name}` replaced by its field's value, cut into the pieces the highlighted values mark. */
export function filledText(text: string, values: ReadonlyMap<string, FieldValue>): TextSegment[] {
  // Split by a pattern with one group, the text alternates with the names of the fields: the odd elements are the names
  const segments: TextSegment[] = text.split(/\{([^{}]*)\}/).map((part, index) => {
    if (index % 2 === 0) {
      return { text: part }
    }
    const value = values.get(part)
    return value?.highlight === undefined ? { text: value?.text ?? '' } : { text: value.text, kind: value.highlight }
  })
  return segments.filter((segment) => segment.text !== '')
}
