import { z } from 'zod'

// The users' data requests in the admin area (task 13.10): the outside domains they call and their failures, and the global block list of domains.

/** The days of the calls that the page counts, and that the service keeps. */
export const DATA_REQUEST_DAYS_KEPT = 30

/** The most domains the list of the calls shows: the ones with the most problems first. */
export const ADMIN_DATA_REQUEST_HOSTS = 200

/** The longest domain name there is. */
export const LONGEST_DOMAIN_NAME = 253

/** Why a call failed or was refused: what a guard of the service stopped, or how the domain's answer was no use. */
export const DATA_REQUEST_REASON = {
  NotHttps: 'not-https',
  ForbiddenAddress: 'forbidden-address',
  BlockedDomain: 'blocked-domain',
  Timeout: 'timeout',
  TooLarge: 'too-large',
  TooManyRedirects: 'too-many-redirects',
  /** The domain answered with a status that is not a success. */
  Status: 'status',
  /** There was no usable answer: a lost connection, or one that cannot be read. */
  NoAnswer: 'no-answer'
} as const
export type DataRequestReason = (typeof DATA_REQUEST_REASON)[keyof typeof DATA_REQUEST_REASON]

/** The two ways a call goes wrong: a guard of the service stopped it, or the domain gave no usable answer. */
export const DATA_REQUEST_PROBLEM_KIND = { Refused: 'refused', Failed: 'failed' } as const
export type DataRequestProblemKind = (typeof DATA_REQUEST_PROBLEM_KIND)[keyof typeof DATA_REQUEST_PROBLEM_KIND]

export const dataRequestReasonSchema = z.enum(DATA_REQUEST_REASON)
export const dataRequestProblemKindSchema = z.enum(DATA_REQUEST_PROBLEM_KIND)

/** The last call of a domain that went wrong. */
export const dataRequestProblemSchema = z.object({
  kind: dataRequestProblemKindSchema,
  reason: dataRequestReasonSchema,
  /** The status the domain answered with, for the reason `status`. */
  status: z.number().int().nullable(),
  at: z.iso.datetime()
})

/** An outside domain the users' requests called in the days kept, with what the calls came to. */
export const dataRequestHostSchema = z.object({
  host: z.string(),
  calls: z.number().int().nonnegative(),
  /** The calls with no usable answer. */
  failures: z.number().int().nonnegative(),
  /** The calls that a guard of the service stopped. */
  refusals: z.number().int().nonnegative(),
  lastProblem: dataRequestProblemSchema.nullable(),
  /** Whether the domain, or one above it, is on the block list now. */
  blocked: z.boolean()
})

export const dataRequestHostsSchema = z.object({
  days: z.number().int().positive(),
  /** The domains with the most problems first, at most a page. */
  hosts: z.array(dataRequestHostSchema),
  /** Every domain called in the days kept. */
  total: z.number().int().nonnegative()
})

export const blockedDomainSchema = z.object({ domain: z.string(), blockedAt: z.iso.datetime() })

export const blockedDomainsSchema = z.object({ domains: z.array(blockedDomainSchema) })

/** A name typed as it is: no scheme, port, path or user in front of it. */
const BARE_NAME = /^[^\s/?#@:\\]+$/
const LABEL = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/

/**
 * The domain a text names, as the block list keeps it: the host of an address, or a name as it is typed, in lower case with no final dot and in the
 * form of ASCII (as a request's host is read); nothing when it is not a domain name.
 */
export function blockedDomainOf(text: string): string | null {
  const typed = text.trim()
  const address = typed.includes('://')
    ? URL.parse(typed)
    : BARE_NAME.test(typed)
      ? URL.parse(`https://${typed}`)
      : null
  if (address === null || address.username !== '' || address.password !== '') return null
  const name = address.hostname.toLowerCase().replace(/\.$/, '')
  if (name.length === 0 || name.length > LONGEST_DOMAIN_NAME) return null
  return name.split('.').every((label) => LABEL.test(label) && label.length <= 63) ? name : null
}

/** A domain to block: a name, or an address that holds one. */
export const blockDomainSchema = z.strictObject({
  domain: z
    .string()
    .trim()
    .min(1)
    .max(2 * LONGEST_DOMAIN_NAME)
    .refine((text) => blockedDomainOf(text) !== null)
})

export type DataRequestProblem = z.infer<typeof dataRequestProblemSchema>
export type DataRequestHost = z.infer<typeof dataRequestHostSchema>
export type DataRequestHostList = z.infer<typeof dataRequestHostsSchema>
export type BlockedDomain = z.infer<typeof blockedDomainSchema>
export type BlockedDomainList = z.infer<typeof blockedDomainsSchema>
export type BlockDomain = z.infer<typeof blockDomainSchema>
