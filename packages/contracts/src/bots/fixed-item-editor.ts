import { z } from 'zod'
import { apiFieldSchema, headerName, requestSchema } from './fixed-item-schema.js'
import { id } from './schema-parts.js'

// What the editor of the requests (12.14) sends and gets: the secret headers it saves apart from the configuration, and the test of a
// fixed item's requests.

/** A secret header's value: one line of printable ASCII, which is what an HTTP header holds. */
const secretValue = z
  .string()
  .trim()
  .min(1, 'must not be empty')
  .max(1000, 'must be at most 1000 characters')
  .regex(/^[\x20-\x7e]+$/, 'must be one line of Latin letters, digits and signs')

/** The most requests one test sends. */
export const MAX_TESTED_REQUESTS = 5

export const requestSecretSchema = z.strictObject({
  itemId: id,
  requestId: id,
  header: headerName,
  value: secretValue
})

/** A saved secret header: `<item>/<request>/<header>`, the header in lower case, and its masked hint. */
export const requestSecretStatusSchema = z.object({ name: z.string(), hint: z.string(), updatedAt: z.iso.datetime() })

export const requestSecretListSchema = z.object({ secrets: z.array(requestSecretStatusSchema) })

/**
 * A test of a fixed item's requests: the requests and the fields as the form holds them, and the values of the secret headers, which the
 * API cannot read back once saved, so a test is given them again.
 */
export const fixedItemTestSchema = z.strictObject({
  requests: z.array(requestSchema).min(1).max(MAX_TESTED_REQUESTS),
  fields: z.array(apiFieldSchema).max(20).default([]),
  secrets: z
    .array(z.strictObject({ requestId: id, header: headerName, value: secretValue }))
    .max(20)
    .default([])
})

/** Why a request gave no answer, or a field no value; `detail` says more, in English. */
export const FIXED_ITEM_TEST_PROBLEM = {
  /** A secret header of the request was given no value. */
  KeyMissing: 'key_missing',
  /** A guard of the data requests stopped it. */
  Refused: 'refused',
  /** No answer, or an answer that is not a success. */
  Failed: 'failed',
  /** The answer of a field with a JSON path is not JSON. */
  NotJson: 'not_json',
  /** The answer has nothing at the field's path or selector. */
  NotFound: 'not_found',
  /** The value fails the field's checks. */
  Invalid: 'invalid'
} as const

const problem = z.object({ code: z.enum(FIXED_ITEM_TEST_PROBLEM), detail: z.string().optional() })

export const fixedItemTestResultSchema = z.object({
  answers: z.array(
    z.object({
      requestId: z.string(),
      /** The answer's text, cut after its first characters. */
      body: z.string().optional(),
      cut: z.boolean(),
      problem: problem.optional()
    })
  ),
  values: z.array(z.object({ name: z.string(), value: z.string().optional(), problem: problem.optional() }))
})

export type RequestSecret = z.infer<typeof requestSecretSchema>
export type RequestSecretStatus = z.infer<typeof requestSecretStatusSchema>
export type RequestSecretList = z.infer<typeof requestSecretListSchema>
export type FixedItemTest = z.infer<typeof fixedItemTestSchema>
export type FixedItemTestResult = z.infer<typeof fixedItemTestResultSchema>
export type FixedItemTestProblem = z.infer<typeof problem>
