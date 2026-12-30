import { z } from 'zod'
import { blockedDomainOf } from './data-requests.js'

// The outside sources in the admin area (record 0015, task 28.5): each source's limit, its queue, its pause, its counts and the servers that fetch it.

/** What an admin may set; a pause longer than a minute would stop every bot of the source for a slip of the hand. */
export const OUTSIDE_LIMIT_BOUNDS = {
  longestPauseMs: 60_000,
  mostPerMinute: 10_000,
  mostPerHour: 100_000,
  mostAtOnce: 1000,
  minTries: 1,
  maxTries: 5,
  defaultTries: 3
} as const

/** How long a change takes at most to reach a process that did not make it: the processes read the limits again this often. */
export const OUTSIDE_LIMITS_REACH_MS = 5000

/** The most hosts the page lists after the sources that have a name: those with the most trouble first. */
export const ADMIN_OUTSIDE_HOSTS = 100

/** Why a limit is refused: the text of the reason is the page's, in the admin's language. */
export const OUTSIDE_LIMIT_PROBLEM = {
  /** The pause's "from" is over its "to". */
  PauseOrder: 'pause-order',
  /** The pause is longer than a minute. */
  PauseLong: 'pause-long'
} as const
export type OutsideLimitProblem = (typeof OUTSIDE_LIMIT_PROBLEM)[keyof typeof OUTSIDE_LIMIT_PROBLEM]

const milliseconds = z.number().int().min(0)
const count = (most: number): z.ZodNumber => z.number().int().min(1).max(most)

/** A pause between two requests of a source: each one is drawn within the range, and the same number at both ends is a fixed pause. */
export const pauseRangeSchema = z.strictObject({ fromMs: milliseconds, toMs: milliseconds })

/** What holds the requests of a source back, each part off when it is `null`, and how many tries a request has. */
export const outsideLimitFieldsSchema = z.strictObject({
  pause: pauseRangeSchema.nullable(),
  perMinute: count(OUTSIDE_LIMIT_BOUNDS.mostPerMinute).nullable(),
  perHour: count(OUTSIDE_LIMIT_BOUNDS.mostPerHour).nullable(),
  atOnce: count(OUTSIDE_LIMIT_BOUNDS.mostAtOnce).nullable(),
  tries: z.number().int().min(OUTSIDE_LIMIT_BOUNDS.minTries).max(OUTSIDE_LIMIT_BOUNDS.maxTries)
})

/** What is wrong with a pause, or nothing: the one rule of the page and of the route. */
export function outsideLimitProblem(limit: {
  readonly pause: { readonly fromMs: number; readonly toMs: number } | null
}): OutsideLimitProblem | null {
  if (limit.pause === null) return null
  if (limit.pause.fromMs > limit.pause.toMs) return OUTSIDE_LIMIT_PROBLEM.PauseOrder
  if (limit.pause.toMs > OUTSIDE_LIMIT_BOUNDS.longestPauseMs) return OUTSIDE_LIMIT_PROBLEM.PauseLong
  return null
}

/** A limit to set: a pause whose "from" is over its "to", or that is longer than 60 seconds, is refused, its reason as the message of the issue. */
export const outsideLimitSchema = outsideLimitFieldsSchema.superRefine((limit, context) => {
  const problem = outsideLimitProblem(limit)
  if (problem !== null) context.addIssue({ code: 'custom', path: ['pause'], message: problem })
})

/** The counts of the door for one source in a time: each a number of requests or of searches. */
export const outsideCountsSchema = z.object({
  requests: z.number().int().nonnegative(),
  refused: z.number().int().nonnegative(),
  triedAgain: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  empty: z.number().int().nonnegative(),
  leftOut: z.number().int().nonnegative(),
  noTurn: z.number().int().nonnegative()
})

export type ShownOutsideCounts = z.infer<typeof outsideCountsSchema>

/** What no request counted: the counts of a source that was not asked. */
export const NO_COUNTS_SHOWN: ShownOutsideCounts = {
  requests: 0,
  refused: 0,
  triedAgain: 0,
  failed: 0,
  empty: 0,
  leftOut: 0,
  noTurn: 0
}

/** What an admin reads of what a server may read: everything, only the sources named, or everything except them (28.4). */
export const fetchingRuleSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('all') }),
  z.object({ kind: z.literal('only'), sources: z.array(z.string()) }),
  z.object({ kind: z.literal('except'), sources: z.array(z.string()) })
])

/** What a server's requests came to in a time: the requests it was given, the refusals of the sites among them, and the failures (28.10). */
export const fetcherCountsSchema = z.object({
  requests: z.number().int().nonnegative(),
  refused: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative()
})

/** A server that fetches: the main server and the others of the list (28.4), which this page lists and the page of the fetching servers changes (28.10). */
export const outsideFetcherSchema = z.object({
  name: z.string(),
  /** The main server fetches built in and is always there. */
  main: z.boolean(),
  /** The public address the server goes out by: never the address the main server asks it on, and never its secret. */
  publicAddress: z.string().nullable(),
  paused: z.boolean(),
  /** Whether the last request that went to it was answered by it: nothing for a server that was not asked yet. */
  answers: z.boolean().nullable(),
  /** Since when it answers, or since when it does not. */
  since: z.iso.datetime().nullable(),
  /** What it reads: a server of the list with no rule reads nothing, the main server with none reads everything. */
  reads: fetchingRuleSchema.nullable(),
  /** Its requests and refusals of the last 24 hours (28.10). */
  day: fetcherCountsSchema
})

/** One outside source: its limit, its queue, its pause, what it came to, and who fetches it. */
export const outsideSourceSchema = z.object({
  /** The name of a source that has one (`google-news`), or the host that was asked: never an address with a path or a query. */
  id: z.string(),
  /** A source with a name of its own, from the one list that the rules of the fetching servers read too. */
  named: z.boolean(),
  /** The limit as it stands now: the admins' or the code's own. */
  limit: outsideLimitSchema,
  /** What the limit is when the code's default stands. */
  defaultLimit: outsideLimitSchema,
  /** An admin has set the limit of this source: "put back the default" takes the setting away. */
  changed: z.boolean(),
  /** Nothing holds its requests back: no pause, no number of requests, no number at once. */
  unlimited: z.boolean(),
  day: outsideCountsSchema,
  week: outsideCountsSchema,
  waiting: z.number().int().nonnegative(),
  /** How long the request that has waited longest has waited. */
  longestWaitMs: z.number().int().nonnegative(),
  /** Until when a refusal pauses the source, for every bot. */
  pausedUntil: z.iso.datetime().nullable(),
  /** The servers that fetch it by the rules now, by name; none when no server is given it. */
  fetchedBy: z.array(z.string())
})

export const outsideSourcesSchema = z.object({
  /** The sources that have a name, from the one list. */
  sources: z.array(outsideSourceSchema),
  /** The hosts that were asked in the last days or have a limit, the ones with the most trouble first, at most a page. */
  hosts: z.array(outsideSourceSchema),
  hostsTotal: z.number().int().nonnegative(),
  fetchers: z.array(outsideFetcherSchema),
  /** The most seconds that a change may need to reach the processes that did not make it. */
  reachMs: z.number().int().positive(),
  now: z.iso.datetime()
})

/** The id of a source in a path: a name or a host, never an address. */
export const outsideSourceIdSchema = z
  .string()
  .min(1)
  .max(253)
  .refine((id) => blockedDomainOf(id) === id)

export type OutsideLimit = z.infer<typeof outsideLimitSchema>
export type OutsideFetcher = z.infer<typeof outsideFetcherSchema>
export type OutsideSource = z.infer<typeof outsideSourceSchema>
export type OutsideSources = z.infer<typeof outsideSourcesSchema>
export type FetchingRule = z.infer<typeof fetchingRuleSchema>
