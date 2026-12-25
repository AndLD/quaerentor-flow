import { z } from 'zod'
import {
  API_METHOD,
  FIELD_TYPE,
  FIXED_ITEM_KIND,
  HIGHLIGHT_KIND,
  MAX_SEARCH_QUERY_LENGTH,
  WEEKDAY
} from './configuration-terms.js'
import {
  fieldNamesOf,
  id,
  isDateFormat,
  refuseRepeats,
  text,
  variablesAreDates,
  variablesAreKnown,
  withDatesOfExample
} from './schema-parts.js'

// The schema of a fixed item of a topic, the rules of 0.1.0's topics file (task 8.6 and 8.7). Objects are strict, so a misspelt field is
// named rather than ignored. The guards of a request at run time are the runner's (11.10); this checks what a save can know.

const fieldName = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_]*$/, 'must be letters, digits and underscores, starting with a letter')
const whole = z.number().int('must be a whole number')

/** A text whose variables are all dates with a format, such as `{date:yyyyMMdd}`. */
const withDates = z.string().superRefine(variablesAreDates)

/** A text of a data request, whose variables are dates or the secrets of the bot, such as `{secret:API_KEY}` (I-196). */
const withVariables = z.string().superRefine(variablesAreKnown)

/** Refuses an address that is not HTTPS once its variables are replaced. */
function isHttps(value: string, context: z.RefinementCtx): void {
  if (!URL.canParse(withDatesOfExample(value)) || new URL(withDatesOfExample(value)).protocol !== 'https:') {
    context.addIssue({ code: 'custom', message: 'must be an HTTPS address' })
  }
}

/** An address with its variables, which, once they are replaced, is HTTPS. */
const address = withDates.superRefine(isHttps)

/** What stands for a secret while an address is parsed to see where it lands: a word no host of the service's users is made of. */
const MARKER = 'zzsecretmarkerzz'

/**
 * The address of a request: its variables may be secrets too, but not where the address puts its host or its credentials, which the logs and the
 * admin area name (the domains that the users' requests call). The address is read as the URL parser reads it, with a marker in the place of
 * each secret, so that no way of writing the scheme or the slashes hides one there.
 */
const requestAddress = withVariables.superRefine(isHttps).superRefine((value, context) => {
  const marked = withDatesOfExample(value.replace(/\{secret:[^{}]*\}/g, MARKER))
  const parsed = URL.parse(marked)
  const inAuthority =
    parsed !== null && `${parsed.hostname}\n${parsed.username}\n${parsed.password}`.toLowerCase().includes(MARKER)
  if (value.includes('{secret:') && (inAuthority || !/^https:\/\/[^/\\\s]/i.test(value))) {
    context.addIssue({
      code: 'custom',
      message: 'must not hold a {secret:NAME} in its host, and must start with https://'
    })
  }
})

const weekdays = z
  .array(z.enum(WEEKDAY, `must be one of ${Object.values(WEEKDAY).join(', ')}`))
  .min(1, 'must hold at least one day')
  .refine((days) => new Set(days).size === days.length, 'repeats a day')
  .optional()

const fieldBase = { name: fieldName, highlight: z.enum(HIGHLIGHT_KIND).optional() }

const numberShape = {
  type: z.literal(FIELD_TYPE.Number),
  min: z.number().optional(),
  max: z.number().optional(),
  decimals: whole.min(0, 'must not be below 0').max(6, 'must be at most 6').optional(),
  decimalComma: z.boolean().default(false)
}
const textShape = { type: z.literal(FIELD_TYPE.Text), maxLength: whole.positive('must be more than 0').optional() }
const dateShape = {
  type: z.literal(FIELD_TYPE.Date),
  format: z.string().refine(isDateFormat, 'must hold yyyy, yy, MM or dd').default('dd.MM.yyyy')
}

const PATH_STEP = /^(?:\.[A-Za-z_$][\w$]*|\[\d+\]|\['[^'\\]*'\]|\["[^"\\]*"\])/

/** Whether a JSON path is of the subset the fixed items use (`$`, `.name`, `[0]`, `['name']`). */
export function isJsonPath(path: string): boolean {
  if (!path.startsWith('$')) return false
  let rest = path.slice(1)
  for (let step = PATH_STEP.exec(rest); step !== null; step = PATH_STEP.exec(rest)) rest = rest.slice(step[0].length)
  return rest.length === 0
}

/** The most characters of a selector of a page. */
const MAX_SELECTOR_LENGTH = 200

// Where a field's value is in the answer: a JSON path of a JSON answer, or a selector of a page (an HTML answer), the text of its first match
const apiShape = {
  request: id.optional(),
  path: z.string().refine(isJsonPath, 'must be a JSON path such as $[0].rate or $.data.value').optional(),
  selector: z
    .string()
    .trim()
    .min(1, 'must not be empty')
    .max(MAX_SELECTOR_LENGTH, `must be at most ${String(MAX_SELECTOR_LENGTH)} characters`)
    .optional()
}

/** The headers a request may not set: the client sets them itself, or they would carry what is not the request's. */
const RESERVED_HEADERS = new Set([
  'host',
  'content-length',
  'transfer-encoding',
  'connection',
  'upgrade',
  'te',
  'trailer',
  'keep-alive',
  'proxy-authorization',
  'proxy-connection',
  'cookie'
])

/** A header's name: a token of HTTP, and none of the reserved ones. */
export const headerName = z
  .string()
  .regex(/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,64}$/, 'must be a header name of letters, digits and -')
  .refine((name) => !RESERVED_HEADERS.has(name.toLowerCase()), 'is a header the service sets itself')

/** A header's value: one line of visible characters, whose variables may be dates or secrets. */
const headerValue = withVariables.max(1000, 'must be at most 1000 characters').regex(/^[^\r\n\0]*$/, 'must be one line')

export const apiFieldSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...fieldBase, ...apiShape, ...numberShape }),
  z.strictObject({ ...fieldBase, ...apiShape, ...textShape }),
  z.strictObject({ ...fieldBase, ...apiShape, ...dateShape })
])

export const requestSchema = z
  .strictObject({
    id: id.default('main'),
    method: z.enum(API_METHOD).default(API_METHOD.Get),
    url: requestAddress,
    query: z.record(z.string(), withVariables).default({}),
    body: z.record(z.string(), withVariables).optional(),
    /** The values of the headers may hold `{secret:NAME}`: a key is kept by its name apart from the configuration, never in it (I-196). */
    headers: z.record(z.string(), headerValue).default({})
  })
  .superRefine((request, context) => {
    for (const name of Object.keys(request.headers)) {
      for (const issue of headerName.safeParse(name).error?.issues ?? []) {
        context.addIssue({ code: 'custom', path: ['headers', name], message: issue.message })
      }
    }
    const names = Object.keys(request.headers).map((name) => name.toLowerCase())
    names.forEach((name, index) => {
      if (names.indexOf(name) !== index) {
        context.addIssue({ code: 'custom', path: ['headers'], message: `repeats the header "${name}"` })
      }
    })
  })

interface FieldsOfText {
  readonly text: string
  readonly fields: readonly {
    readonly name: string
    readonly type: string
    readonly min?: number
    readonly max?: number
  }[]
}

/** The fields of a fixed item and the names its text holds agree: no field twice, each one in the text, and each name of the text a field. */
function refuseFieldMismatches(item: FieldsOfText, context: z.RefinementCtx): void {
  const names = item.fields.map((field) => field.name)
  refuseRepeats(names, (index) => ['fields', index, 'name'], context, 'field')
  const named = fieldNamesOf(item.text)
  item.fields.forEach((field, index) => {
    if ((field.min ?? -Infinity) > (field.max ?? Infinity)) {
      context.addIssue({ code: 'custom', path: ['fields', index, 'min'], message: 'must not be above max' })
    }
    if (!named.includes(field.name)) {
      context.addIssue({
        code: 'custom',
        path: ['fields', index, 'name'],
        message: `is not {${field.name}} of the text`
      })
    }
  })
  for (const name of named.filter((name) => !names.includes(name))) {
    context.addIssue({ code: 'custom', path: ['text'], message: `has {${name}}, which is not a field of the item` })
  }
}

const itemBase = {
  id,
  weekdays,
  position: whole.positive('must be 1 or more').default(1),
  emoji: text.optional(),
  text,
  subject: z.array(text).min(1, 'must hold at least one word')
}

/** A fixed item filled by an outside API. */
export const apiFixedItemSchema = z
  .strictObject({
    ...itemBase,
    kind: z.literal(FIXED_ITEM_KIND.Api),
    link: address,
    label: text,
    timeoutMs: whole.positive('must be more than 0').max(60_000, 'must be at most 60000').default(10_000),
    retries: whole.min(0, 'must not be below 0').max(5, 'must be at most 5').default(2),
    requests: z.array(requestSchema).min(1, 'must hold at least one request'),
    fields: z.array(apiFieldSchema).min(1, 'must hold at least one field')
  })
  .superRefine((item, context) => {
    const requestIds = item.requests.map((request) => request.id)
    refuseRepeats(requestIds, (index) => ['requests', index, 'id'], context)
    item.fields.forEach((field, index) => {
      if ((field.path === undefined) === (field.selector === undefined)) {
        context.addIssue({
          code: 'custom',
          path: ['fields', index, 'path'],
          message: 'must have either a JSON path or a selector of a page'
        })
      }
      if (field.request === undefined ? requestIds.length > 1 : !requestIds.includes(field.request)) {
        context.addIssue({
          code: 'custom',
          path: ['fields', index, 'request'],
          message:
            field.request === undefined
              ? 'must name one of the requests, since there are several'
              : `names "${field.request}", which is not a request of the item`
        })
      }
    })
    refuseFieldMismatches(item, context)
  })

const searchFieldSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...fieldBase, description: text, ...numberShape }),
  z.strictObject({ ...fieldBase, description: text, ...textShape }),
  z.strictObject({ ...fieldBase, description: text, ...dateShape })
])

/** A fixed item filled from a search; its sources are checked against the bot's sources by the configuration's schema. */
export const searchFixedItemSchema = z
  .strictObject({
    ...itemBase,
    kind: z.literal(FIXED_ITEM_KIND.Search),
    query: text.max(MAX_SEARCH_QUERY_LENGTH, `must be at most ${String(MAX_SEARCH_QUERY_LENGTH)} characters`),
    description: text,
    sources: z.array(id).default([]),
    lookBackHours: whole.positive('must be more than 0').max(168, 'must be at most 168').default(24),
    fields: z.array(searchFieldSchema).min(1, 'must hold at least one field')
  })
  .superRefine(refuseFieldMismatches)

/** A fixed item of either kind. */
export const fixedItemSchema = z.discriminatedUnion('kind', [apiFixedItemSchema, searchFixedItemSchema])

export type FixedItem = z.infer<typeof fixedItemSchema>
