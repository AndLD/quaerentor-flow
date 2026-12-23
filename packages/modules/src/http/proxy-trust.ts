import { BlockList, isIP } from 'node:net'
import { z } from 'zod'

/** The proxies in front of the API that the address of a request may be taken from (I-161). */
export interface ProxyTrust {
  /** Whether a connection from this address is a trusted proxy's, so that its `X-Forwarded-For` is true. */
  readonly trusts: (address: string) => boolean
  /** How many trusted proxies stand between the client and the API: one edge proxy, two with a CDN before it. */
  readonly hops: number
}

/** The setting `API_TRUSTED_PROXIES` names these groups of addresses. */
const GROUPS: Readonly<Record<string, readonly string[]>> = {
  loopback: ['127.0.0.0/8', '::1/128'],
  // The private networks that the proxy and the API share (a container network, a VM's own): never the public internet
  private: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16', 'fc00::/7', 'fe80::/10']
}

const DEFAULT_TRUSTED = 'loopback,private'
const MAX_HOPS = 10

function ruleOf(entry: string): { readonly address: string; readonly prefix: number | undefined } | undefined {
  const [address = '', length, ...rest] = entry.split('/')
  const family = isIP(address)
  const prefix = length === undefined ? undefined : Number(length)
  const widest = family === 4 ? 32 : 128
  const valid =
    family !== 0 &&
    rest.length === 0 &&
    (prefix === undefined || (/^\d+$/.test(length ?? '') && prefix >= 0 && prefix <= widest))
  return valid ? { address, prefix } : undefined
}

const trustedEntriesSchema = z
  .string()
  .default(DEFAULT_TRUSTED)
  .transform((value) =>
    value
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry !== '')
  )
  .refine(
    (entries) => entries.every((entry) => GROUPS[entry] !== undefined || ruleOf(entry) !== undefined),
    'Names loopback, private, addresses or networks such as 10.0.0.0/8, separated by commas'
  )

/** The environment values that say which proxies stand in front of the API; both are optional, and the defaults fit one edge proxy. */
export const proxyTrustEnvironment = {
  /** Where the proxies connect from: `loopback`, `private`, addresses and networks (CIDR), separated by commas; empty trusts none. */
  API_TRUSTED_PROXIES: trustedEntriesSchema,
  /** How many trusted proxies are in front of the API (the edge proxy, and a CDN before it makes two). */
  API_PROXY_HOPS: z.coerce.number().int().min(1).max(MAX_HOPS).default(1)
}

/** The trust of an environment that `proxyTrustEnvironment` checked. */
export function proxyTrustOf(environment: {
  readonly API_TRUSTED_PROXIES: readonly string[]
  readonly API_PROXY_HOPS: number
}): ProxyTrust {
  const proxies = new BlockList()
  for (const entry of environment.API_TRUSTED_PROXIES) {
    for (const rule of GROUPS[entry] ?? [entry]) {
      const { address, prefix } = ruleOf(rule) ?? { address: rule, prefix: undefined }
      const type = isIP(address) === 4 ? 'ipv4' : 'ipv6'
      if (prefix === undefined) {
        proxies.addAddress(address, type)
      } else {
        proxies.addSubnet(address, prefix, type)
      }
    }
  }
  return {
    hops: environment.API_PROXY_HOPS,
    trusts: (address) => {
      const family = isIP(address)
      return family !== 0 && proxies.check(address, family === 4 ? 'ipv4' : 'ipv6')
    }
  }
}

/** The proxies of one edge proxy that runs on the machine or in the private network of the API, which every deployment so far is. */
export const PROXIES_IN_FRONT: ProxyTrust = proxyTrustOf({
  API_TRUSTED_PROXIES: ['loopback', 'private'],
  API_PROXY_HOPS: 1
})

/** The injection token of the `ProxyTrust` of the API. */
export const PROXY_TRUST = Symbol('ProxyTrust')
