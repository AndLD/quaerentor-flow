import { z } from 'zod'
import { apiFieldSchema, requestSchema } from './fixed-item-schema.js'
import { MAX_REQUEST_SECRETS, SECRET_NAME } from './schema-parts.js'

// What the editor of the requests (12.14) sends and gets: the secrets of a bot that it saves apart from the configuration (I-196), and the
// test of a fixed item's requests.

/** A secret's value: one line of printable ASCII, which is what a header, an address and a body hold. */
const secretValue = z
  .string()
  .trim()
  .min(8, 'must be at least 8 characters')
  .max(1000, 'must be at most 1000 characters')
  .regex(/^[\x20-\x7e]+$/, 'must be one line of Latin letters, digits and signs')

/** The most requests one test sends. */
export const MAX_TESTED_REQUESTS = 5

/** The name of a secret of a bot, which a request writes as `{secret:NAME}`. */
export const requestSecretNameSchema = z
  .string()
  .regex(SECRET_NAME, 'must be letters, digits and underscores, starting with a letter, at most 40')

/** What the user gives a secret: its value, which is kept encrypted and never read back. */
export const requestSecretSchema = z.strictObject({ value: secretValue })

/** A saved secret: its name and its masked hint. */
export const requestSecretStatusSchema = z.object({ name: z.string(), hint: z.string(), updatedAt: z.iso.datetime() })

export const requestSecretListSchema = z.object({ secrets: z.array(requestSecretStatusSchema) })

/**
 * A test of a fixed item's requests: the requests and the fields as the form holds them, and the values of the secrets they use, which the
 * API cannot read back once saved, so a test is given them again.
 */
export const fixedItemTestSchema = z.strictObject({
  requests: z.array(requestSchema).min(1).max(MAX_TESTED_REQUESTS),
  fields: z.array(apiFieldSchema).max(20).default([]),
  secrets: z
    .array(z.strictObject({ name: requestSecretNameSchema, value: secretValue }))
    .max(MAX_REQUEST_SECRETS)
    .default([])
})

/** Why a request gave no answer, or a field no value; `detail` says more, in English. */
export const FIXED_ITEM_TEST_PROBLEM = {
  /** A secret that a request uses was given no value; the detail is its name. */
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
