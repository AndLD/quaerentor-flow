// The fetching servers of the outside reads (record 0015, task 28.4): who may read which source, and what may leave the main server at all.
import { isIP } from 'node:net'
import type { SecretPlace } from '@quaerentor/kernel'
import { BING_NEWS_SOURCE, GOOGLE_NEWS_SOURCE, sourceOfAddress } from './outside-limit.js'

/** The name of the main server, the first entry of the list: it fetches built in, is always there, and is no row of the table of servers. */
export const MAIN_SERVER = 'main'

/** The sources that have a name of their own, to be named in what a server reads; the Telegram of 0.4.0 is added when it is built. */
export const NAMED_SOURCES: readonly string[] = [GOOGLE_NEWS_SOURCE, BING_NEWS_SOURCE]

/** The one name that stands for every other source: the feeds and the sites of any address. */
export const FEEDS_SOURCE = 'feeds'

/** The name that a source is read under in the rules: its own when it has one, `feeds` for the rest (a host that is asked). */
export const readingNameOf = (source: string): string => (NAMED_SOURCES.includes(source) ? source : FEEDS_SOURCE)

/** What a server reads: everything, only the sources named, or everything except them. */
export type ReadsRule =
  | { readonly kind: 'all' }
  | { readonly kind: 'only'; readonly sources: readonly string[] }
  | { readonly kind: 'except'; readonly sources: readonly string[] }

export const READS_ALL: ReadsRule = { kind: 'all' }

/** Whether a rule lets its server read a source. */
export function reads(rule: ReadsRule, source: string): boolean {
  if (rule.kind === 'all') return true
  const named = rule.sources.includes(readingNameOf(source))
  return rule.kind === 'only' ? named : !named
}

/** A fetching server of the list, as the store holds it (the main server is no entry of it). */
export interface FetchingServer {
  /** Its name in the list: lower case letters, digits and dashes, never `main`. */
  readonly name: string
  /** Where the main server asks it, on the network: `http://fetcher:3003` on the network of the compose file, `https://…` anywhere else. */
  readonly address: string
  /** The public address the server goes out by, which the limits count: the same text for the servers that share one, `main` for one that goes out by the main server's own. */
  readonly publicAddress: string
  /** Its secret, sealed as the tokens are: opened only where it is used. */
  readonly sealedSecret: string
  readonly paused: boolean
  /** It passed a check (28.10): until then it takes no request, whatever its rule says. */
  readonly checked: boolean
  /** The SHA-256 fingerprint of the certificate it proved with its secret at its first check: the main server trusts that one alone. None for a server on the network of the compose file. */
  readonly certificateFingerprint: string | null
}

/**
 * What every process takes whole: the list, and what each one reads, with the version of the rules. A server of the list with no rule reads nothing,
 * so that a new one never starts with sources nobody meant for it; the main server with no rule reads everything.
 */
export interface FetchingSnapshot {
  readonly version: number
  readonly servers: readonly FetchingServer[]
  /** The rules by the name of the server, `main` included. */
  readonly rules: Readonly<Record<string, ReadsRule>>
}

/** What a process that has read nothing yet goes by: the main server alone, reading everything, as on production. */
export const MAIN_ALONE: FetchingSnapshot = { version: 0, servers: [], rules: {} }

/** Whether a server of the snapshot may be given a new request of a source. */
export function mayRead(snapshot: FetchingSnapshot, server: FetchingServer, source: string): boolean {
  const rule = Object.hasOwn(snapshot.rules, server.name) ? snapshot.rules[server.name] : undefined
  return !server.paused && server.checked && rule !== undefined && reads(rule, source)
}

/** Whether the main server reads a source by the rules of the snapshot. */
export function mainReads(snapshot: FetchingSnapshot, source: string): boolean {
  return reads(
    (Object.hasOwn(snapshot.rules, MAIN_SERVER) ? snapshot.rules[MAIN_SERVER] : undefined) ?? READS_ALL,
    source
  )
}

/** The sources that no server reads by the rules of a snapshot (with `ignoringPauses`, as if every server worked), in the order of the list: a request of one fails with "no server may fetch it". */
export function unreadOf(snapshot: FetchingSnapshot, ignoringPauses = false): string[] {
  const servers = ignoringPauses ? snapshot.servers.map((server) => ({ ...server, paused: false })) : snapshot.servers
  return [...NAMED_SOURCES, FEEDS_SOURCE].filter(
    (source) => !mainReads(snapshot, source) && !servers.some((server) => mayRead(snapshot, server, source))
  )
}

/** The headers that a request may carry to a fetching server: nothing that can hold a secret. */
export const HEADERS_THAT_LEAVE = new Set([
  'accept',
  'accept-language',
  'accept-encoding',
  'user-agent',
  'cache-control'
])

/** What a request needs to be judged by whether it may leave the main server. */
export interface LeavingRequest {
  /** The address that is asked. A source that has no name of its own (a feed, a site of a user) is asked at an address that a user wrote, which may hold a key (28.3). */
  readonly url?: string
  /** The request is the service's own read of a public page (the library's): its address holds no user's key. */
  readonly own?: boolean
  /** An id of a key that the request is asked with, if it has one. */
  readonly key?: string
  readonly headers: Readonly<Record<string, string>>
  /** The values of the keys that the request carries. */
  readonly keys?: readonly string[]
  readonly method: 'GET' | 'POST'
  readonly body?: unknown
}

/**
 * Whether a request may go to a fetching server: never one that carries a user's key, in its address, its headers or its body, since the fetching
 * server is a machine that the service does not hold the keys of. What carries a header that the list above does not name stays on the main server too.
 */
export function mayLeaveTheMainServer(request: LeavingRequest): boolean {
  if (request.key !== undefined || request.method !== 'GET') return false
  if (
    request.url !== undefined &&
    request.own !== true &&
    !isNamedAddress(request.url) &&
    addressMayHoldKey(request.url)
  ) {
    return false
  }
  if (request.keys !== undefined && request.keys.length > 0) return false
  if (request.body !== undefined) return false
  return Object.keys(request.headers).every((name) => HEADERS_THAT_LEAVE.has(name.toLowerCase()))
}

/** A piece of a path that looks like a secret handed out in an address: long, of letters and digits, with both. */
const TOKEN_LIKE = /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9_-]{20,}$/

/**
 * Whether an address may hold a key that a user put in it (28.3): a private feed names its reader by a query (`?token=`), by a user in the address, or by a
 * piece of its path. The service cannot tell which, so an address with a user, a query, a fragment or a piece of a path that looks like a secret is read by
 * the main server alone, which holds the keys: a fetching server never sees it. A bare address of an outlet's feed or of a page is public, and may leave.
 */
export function addressMayHoldKey(address: string): boolean {
  const url = URL.parse(address)
  if (url === null) return true
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') return true
  return url.pathname.split('/').some((piece) => TOKEN_LIKE.test(piece))
}

/** Whether an address is asked of a source that has a name of its own (Google News, Bing News): its address is the service's, and holds no key of a user. */
const isNamedAddress = (address: string): boolean => readingNameOf(sourceOfAddress(address)) !== FEEDS_SOURCE

const NAME = /^[a-z][a-z0-9-]{0,39}$/

/** Whether a text can name a server of the list. */
export const isServerName = (text: string): boolean => NAME.test(text) && text !== MAIN_SERVER

/** What is wrong with the address of a server, or nothing: a plain address only on the network of the compose file (a name with no dot) or on this machine; anywhere else TLS. */
export function serverAddressProblem(address: string): string | undefined {
  const url = URL.parse(address)
  if (url === null) return 'the address cannot be read'
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'the address is neither http nor https'
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') {
    return 'the address holds a user, a query or a fragment'
  }
  if (url.pathname !== '/') return 'the address holds a path'
  const host = url.hostname
  const onTheNetworkOfTheDeployment = !host.includes('.') && !host.includes(':')
  if (url.protocol === 'http:' && !onTheNetworkOfTheDeployment)
    return 'a server outside the network of the deployment is asked over TLS'
  return undefined
}

/** Where the secret of a fetching server is sealed: it opens only there. */
export const fetcherSecretPlace = (name: string): SecretPlace => ({
  table: 'outside_fetchers',
  rowId: name,
  field: 'secret'
})

/** What is wrong with the address of a server: the key of the page's text for it, which the contracts name too (`FETCHER_PROBLEM`). */
export type AddressProblem =
  'address-unreadable' | 'address-not-web' | 'address-holds' | 'address-main' | 'address-machine' | 'address-needs-tls'

/** The names that the services of the main server have on the network of the compose file: a fetching server is never one of them. */
export const MAIN_SERVER_HOSTS: readonly string[] = ['localhost', 'api', 'runner', 'web', 'caddy', 'postgres', 'redis']

/** What the machine is known by to itself: its names and the addresses of its network interfaces, read where the check is made. */
export interface MachineIdentity {
  readonly names: ReadonlySet<string>
  readonly addresses: ReadonlySet<string>
}

const bare = (host: string): string => host.replace(/^\[|\]$/g, '').toLowerCase()

/**
 * An address in one form, whatever the way it is written: no zone, lower case, IPv6 as a URL writes it, and an IPv4 address inside an IPv6 one (mapped `::ffff:127.0.0.1`,
 * `::ffff:7f00:1`, the old `::127.0.0.1`, or through NAT64 `64:ff9b::7f00:1`) as the plain IPv4 one. A text that is no address is returned as it is, lower case.
 */
export function canonicalAddress(address: string): string {
  const text = address
    .replace(/%.*$/, '')
    .replace(/^\[|\]$/g, '')
    .toLowerCase()
  if (isIP(text) !== 6) return text
  const written = URL.parse(`http://[${text}]/`)?.hostname.replace(/^\[|\]$/g, '') ?? text
  // `::1` has one group and is an IPv6 address of its own; two groups after the prefix are an IPv4 address
  const inside = /^(?:::(?:ffff:)?|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(written)
  if (inside?.[1] === undefined || inside[2] === undefined) return written
  const high = Number.parseInt(inside[1], 16)
  const low = Number.parseInt(inside[2], 16)
  return `${String(high >> 8)}.${String(high & 255)}.${String(low >> 8)}.${String(low & 255)}`
}

/** Whether an address of a host is one that never leaves the machine or names no machine: loopback, unspecified, link-local, or one of the machine's own, in whatever way it is written. */
export function isMachineAddress(address: string, machine: MachineIdentity): boolean {
  const host = canonicalAddress(bare(address))
  if (machine.addresses.has(host) || machine.addresses.has(bare(address))) return true
  const version = isIP(host)
  if (version === 4) {
    const [first = 0, second = 0] = host.split('.').map(Number)
    return first === 0 || first === 127 || (first === 169 && second === 254)
  }
  if (version === 6) return host === '::' || host === '::1' || /^fe[89ab]/.test(host)
  return false
}

/**
 * What is wrong with the address of a server that an admin adds, as the key of the page's text, or nothing: the checks of `serverAddressProblem`, and that the address is
 * never the main server's own (the services of the compose file) nor the machine's (its names, its loopback and link-local addresses, its interfaces). A name that
 * resolves to such an address is judged by the caller, which asks the resolver.
 */
export function fetcherAddressProblem(address: string, machine: MachineIdentity): AddressProblem | undefined {
  const url = URL.parse(address)
  if (url === null) return 'address-unreadable'
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'address-not-web'
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '' || url.pathname !== '/') {
    return 'address-holds'
  }
  const host = bare(url.hostname).replace(/\.$/, '')
  if (MAIN_SERVER_HOSTS.includes(host) && host !== 'localhost') return 'address-main'
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    machine.names.has(host) ||
    isMachineAddress(host, machine)
  ) {
    return 'address-machine'
  }
  const onTheNetworkOfTheDeployment = !host.includes('.') && !host.includes(':')
  if (url.protocol === 'http:' && !onTheNetworkOfTheDeployment) return 'address-needs-tls'
  return undefined
}
