import { z } from 'zod'
import { fetchingRuleSchema, type FetchingRule } from './outside-sources.js'

// The fetching servers in the admin area (record 0015, task 28.10): adding one, what it reads, its check, its pause, a new secret, and taking it away.

/** The name of the main server, the first of the list: it fetches built in, is always there, and is neither paused nor taken away. */
export const MAIN_FETCHER = 'main'

/** The name that stands for every source with no name of its own: the feeds and the sites of any address (28.4). */
export const FEEDS_READING = 'feeds'

/** What an admin may name a server: lower case letters, digits and dashes, the first a letter, never `main`. */
export const FETCHER_NAME = /^[a-z][a-z0-9-]{0,39}$/

/** Why a server is refused when it is added, taken away, or its sources are saved: the key is the page's, in the admin's language, and the message of the error. */
export const FETCHER_PROBLEM = {
  NameInvalid: 'name-invalid',
  NameTaken: 'name-taken',
  AddressUnreadable: 'address-unreadable',
  /** The address is neither http nor https. */
  AddressNotWeb: 'address-not-web',
  /** The address holds a user, a path, a query or a fragment: it is a scheme, a host and a port. */
  AddressHolds: 'address-holds',
  /** A server outside the network of the deployment is asked over TLS alone. */
  AddressNeedsTls: 'address-needs-tls',
  /** The address is the main server's own. */
  AddressMain: 'address-main',
  /** The address is the machine's own or one that never leaves it: a loopback, a link-local or an unspecified address. */
  AddressMachine: 'address-machine',
  PublicAddressEmpty: 'public-address-empty',
  NoSuchServer: 'no-such-server',
  /** The server has not passed a check, so it is given no source. */
  NotChecked: 'not-checked',
  /** The main server is neither paused nor taken away. */
  MainFixed: 'main-fixed',
  /** A rule names a source that is not one of the list. */
  UnknownSource: 'unknown-source',
  /** The service has no public key of the secrets, so it can seal none. */
  SecretsNotConfigured: 'secrets-not-configured'
} as const
export type FetcherProblem = (typeof FETCHER_PROBLEM)[keyof typeof FETCHER_PROBLEM]

export const fetcherNameSchema = z.string().regex(FETCHER_NAME).refine((name) => name !== MAIN_FETCHER)

/** A server to add: its name, the address the main server asks it on, and the public address it goes out by (`main` for one on the main server's own machine). */
export const addFetchingServerSchema = z.strictObject({
  name: z.string().min(1).max(40),
  address: z.string().min(1).max(300),
  publicAddress: z.string().min(1).max(300)
})

/** What every server reads, saved at once, over the version that the form was opened at. */
export const saveFetchingRulesSchema = z.strictObject({
  readAtVersion: z.number().int().nonnegative(),
  rules: z.record(z.string(), fetchingRuleSchema)
})

export const pauseFetchingServerSchema = z.strictObject({
  paused: z.boolean(),
  /** An admin has seen the sources that nobody will read until the server works again, and pauses it all the same. */
  confirmed: z.boolean().default(false)
})

export const removeFetchingServerSchema = z.strictObject({
  /** Taken away at once, whatever requests it has not finished: they are lost to it and fail. */
  withoutWaiting: z.boolean().default(false)
})

export const checkFetchingServerSchema = z.strictObject({
  /** The certificate of the server has changed on purpose: pin the one that it proves now. */
  trustNewCertificate: z.boolean().default(false)
})

export const FETCHER_CHECK_RESULT = {
  Ok: 'ok',
  NoAnswer: 'no-answer',
  WrongSecret: 'wrong-secret',
  NotFetcher: 'not-fetcher',
  CertificateChanged: 'certificate-changed',
  CertificateUnproven: 'certificate-unproven',
  NoRunner: 'no-runner'
} as const

const requestsSchema = z.object({
  requests: z.number().int().nonnegative(),
  refused: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative()
})

/** One server of the form: the main one, then the others of the list. Never its secret. */
export const fetchingServerSchema = z.object({
  name: z.string(),
  main: z.boolean(),
  /** The address that the main server asks it on: seen only by the admins who change the servers. */
  address: z.string().nullable(),
  publicAddress: z.string().nullable(),
  paused: z.boolean(),
  /** It passed a check: until then it takes no request and is given no source. */
  checked: z.boolean(),
  /** Its certificate is pinned: the main server trusts that one alone. */
  pinned: z.boolean(),
  answers: z.boolean().nullable(),
  since: z.iso.datetime().nullable(),
  /** What it reads now: the main server with no rule reads everything, one of the list with none reads nothing. */
  reads: fetchingRuleSchema.nullable(),
  /** The requests that it sent and has not finished, their further tries included. */
  open: z.number().int().nonnegative(),
  day: requestsSchema,
  week: requestsSchema
})

export const fetchingServersSchema = z.object({
  /** The version of the servers and of what they read: a save over another one is refused. */
  version: z.number().int().nonnegative(),
  /** The names of the sources that a server reads by: those with a name, then `feeds`. */
  sources: z.array(z.string()),
  servers: z.array(fetchingServerSchema),
  now: z.iso.datetime()
})

/** A server that was added: its secret, and the command that starts the fetcher with it, both shown this once. */
export const addedFetchingServerSchema = z.object({
  servers: fetchingServersSchema,
  secret: z.string(),
  command: z.string()
})

export const checkedFetchingServerSchema = z.object({
  outcome: z.enum(FETCHER_CHECK_RESULT),
  detail: z.string().nullable(),
  /** Its certificate is pinned after this check. */
  pinned: z.boolean(),
  servers: fetchingServersSchema
})

export type AddFetchingServer = z.infer<typeof addFetchingServerSchema>
export type SaveFetchingRules = z.infer<typeof saveFetchingRulesSchema>
export type PauseFetchingServer = z.infer<typeof pauseFetchingServerSchema>
export type RemoveFetchingServer = z.infer<typeof removeFetchingServerSchema>
export type CheckFetchingServer = z.infer<typeof checkFetchingServerSchema>
export type FetchingServer = z.infer<typeof fetchingServerSchema>
export type FetchingServers = z.infer<typeof fetchingServersSchema>
export type AddedFetchingServer = z.infer<typeof addedFetchingServerSchema>
export type CheckedFetchingServer = z.infer<typeof checkedFetchingServerSchema>

/** Whether a rule lets a server read a source of the list (a name, or `feeds`). */
export function ruleReads(rule: FetchingRule, source: string): boolean {
  if (rule.kind === 'all') return true
  return rule.kind === 'only' ? rule.sources.includes(source) : !rule.sources.includes(source)
}

/** What the rules of the form need of a server to say who reads a source. */
export interface ReaderOf {
  readonly name: string
  readonly main: boolean
  readonly paused: boolean
  readonly checked: boolean
  readonly reads: FetchingRule | null
}

/** The servers that read a source by these rules, the main server first: a paused or unchecked server reads nothing, one with no rule reads nothing, the main server with none everything. */
export function readersOf(source: string, servers: readonly ReaderOf[]): string[] {
  return servers
    .filter((server) => {
      if (server.main) return ruleReads(server.reads ?? { kind: 'all' }, source)
      return !server.paused && server.checked && server.reads !== null && ruleReads(server.reads, source)
    })
    .map(({ name }) => name)
}

/** The sources that no server reads by these rules: what a save, a pause or a taking away must not leave. */
export function unreadSources(sources: readonly string[], servers: readonly ReaderOf[]): string[] {
  return sources.filter((source) => readersOf(source, servers).length === 0)
}
