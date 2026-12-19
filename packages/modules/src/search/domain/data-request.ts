// The guards of the users' data requests (product: data requests, task 11.10): what a request may reach, how long it may take and how much
// it may read. The checks of an address are pure; the adapter of `GuardedFetcher` applies them to every address it connects to.

/** The limits of every data request, in a test and in a run. */
export const DATA_REQUEST_LIMITS = {
  /** The whole request, its redirects included. */
  timeoutMs: 10_000,
  /** The answer read, in bytes (1 MB). */
  maxAnswerBytes: 1024 * 1024,
  /** A feed's answer read, in bytes (10 MB): some outlets' feeds hold several megabytes (I-49). */
  maxFeedBytes: 10 * 1024 * 1024,
  /** The redirects followed, each one checked as the first address is. */
  maxRedirects: 5,
  /** The tests of the editor of the requests a user may send in 24 hours, until the admins set a user's limits (13.x). */
  testsPerDay: 20
} as const

/** Why a guard stopped a data request: told to the admins, and the item is left out of the post. */
export const DATA_REQUEST_REFUSAL = {
  NotHttps: 'not-https',
  ForbiddenAddress: 'forbidden-address',
  BlockedDomain: 'blocked-domain',
  Timeout: 'timeout',
  TooLarge: 'too-large',
  TooManyRedirects: 'too-many-redirects'
} as const
export type DataRequestRefusal = (typeof DATA_REQUEST_REFUSAL)[keyof typeof DATA_REQUEST_REFUSAL]

/** The only scheme a data request may use. */
export const HTTPS_PROTOCOL = 'https:'

/** The IPv4 ranges no data request reaches: this network, private, shared, loopback, link-local (the clouds' metadata), and reserved. */
const FORBIDDEN_IPV4: readonly (readonly [string, number])[] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4]
]

/** The IPv6 ranges no data request reaches: unspecified, loopback, NAT64 and IPv4-translated, unique local, link-local, multicast, documentation. */
const FORBIDDEN_IPV6: readonly (readonly [string, number])[] = [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8]
]

/** The 32 bits of an IPv4 address, or nothing when it is not one. */
function ipv4Bits(address: string): number | undefined {
  const parts = address.split('.')
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return undefined
  return parts.reduce((bits, part) => bits * 256 + Number(part), 0)
}

/** The 128 bits of an IPv6 address, or nothing when it is not one; an embedded IPv4 tail (`::ffff:1.2.3.4`) is read too. */
function ipv6Bits(address: string): bigint | undefined {
  let text = address.toLowerCase()
  const zone = text.indexOf('%')
  if (zone !== -1) text = text.slice(0, zone)
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(text)
  if (tail !== null) {
    const v4 = ipv4Bits(tail[1] as string)
    if (v4 === undefined) return undefined
    text = `${text.slice(0, tail.index)}${(v4 >>> 16).toString(16)}:${(v4 & 0xffff).toString(16)}`
  }
  const halves = text.split('::')
  if (halves.length > 2) return undefined
  const groupsOf = (half: string): string[] => (half === '' ? [] : half.split(':'))
  const head = groupsOf(halves[0] as string)
  const rest = halves.length === 2 ? groupsOf(halves[1] as string) : []
  const missing = 8 - head.length - rest.length
  if (halves.length === 2 ? missing < 1 : missing !== 0) return undefined
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...rest]
  if (groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return undefined
  return groups.reduce((bits, group) => (bits << 16n) | BigInt(Number.parseInt(group, 16)), 0n)
}

const inIpv4Range = (bits: number, [base, prefix]: readonly [string, number]): boolean => {
  const size = 2 ** (32 - prefix)
  return Math.floor(bits / size) === Math.floor((ipv4Bits(base) as number) / size)
}

const inIpv6Range = (bits: bigint, [base, prefix]: readonly [string, number]): boolean => {
  const shift = BigInt(128 - prefix)
  return bits >> shift === (ipv6Bits(base) as bigint) >> shift
}

/** The IPv4 address an IPv6 one maps or embeds (`::ffff:a.b.c.d`, `::a.b.c.d`), whose own ranges then apply. */
function embeddedIpv4(bits: bigint): number | undefined {
  const high = bits >> 32n
  return high === 0xffffn || high === 0n ? Number(bits & 0xffffffffn) : undefined
}

/**
 * Whether an address is one no data request may reach (server-side request forgery): a private, loopback, link-local (the metadata of the
 * clouds), shared or reserved one, of either family. Anything that is not an address is refused too.
 */
export function isForbiddenAddress(address: string): boolean {
  const v4 = ipv4Bits(address)
  if (v4 !== undefined) return FORBIDDEN_IPV4.some((range) => inIpv4Range(v4, range))
  const v6 = ipv6Bits(address)
  if (v6 === undefined) return true
  const mapped = embeddedIpv4(v6)
  if (mapped !== undefined && v6 !== 0n && v6 !== 1n) return FORBIDDEN_IPV4.some((range) => inIpv4Range(mapped, range))
  return FORBIDDEN_IPV6.some((range) => inIpv6Range(v6, range))
}

/** The domain a request's host stands for: lower case, without the final dot and the brackets of an IPv6 address. */
export const hostOf = (url: URL): string =>
  url.hostname
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^\[|\]$/g, '')

/** A host and each domain above it (`a.b.example.com`, `b.example.com`, `example.com`, `com`): a block of any of them blocks the host. */
export function domainsOf(host: string): string[] {
  const labels = host.split('.')
  return labels.map((_, index) => labels.slice(index).join('.'))
}
