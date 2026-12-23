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
  // No proxy: every address is the connection's own. An empty value cannot say it, since the environment's reader counts an empty value as missing
  none: [],
  loopback: ['127.0.0.0/8', '::1/128'],
  // The private networks that the proxy and the API share (a container network, a VM's own): never the public internet
  private: ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16', 'fc00::/7', 'fe80::/10']
}

const DEFAULT_TRUSTED = 'loopback,private'
const MAX_HOPS = 10

interface Rule {
  readonly address: string
  readonly type: 'ipv4' | 'ipv6'
  readonly prefix: number | undefined
}

const NETWORK = /^([^/]+)(?:\/(\d{1,3}))?$/

/** The rule of an address or a network such as `10.0.0.0/8`, or nothing when it is neither. */
function ruleOf(entry: string): Rule | undefined {
  const [, address = '', length] = NETWORK.exec(entry) ?? []
  const family = isIP(address)
  const prefix = length === undefined ? undefined : Number(length)
  const fits = prefix === undefined || prefix <= (family === 4 ? 32 : 128)
  return family !== 0 && fits ? { address, type: family === 4 ? 'ipv4' : 'ipv6', prefix } : undefined
}

/** The rules of a group's name, an address or a network of the setting; nothing when it is none of them. */
function rulesOf(entry: string): readonly Rule[] | undefined {
  if (!Object.hasOwn(GROUPS, entry)) {
    const rule = ruleOf(entry)
    return rule === undefined ? undefined : [rule]
  }
  return (GROUPS[entry] ?? []).flatMap((network) => ruleOf(network) ?? [])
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
    (entries) => entries.every((entry) => rulesOf(entry) !== undefined),
    'Names none, loopback, private, addresses or networks such as 10.0.0.0/8, separated by commas'
  )

/** The environment values that say which proxies stand in front of the API; both are optional, and the defaults fit one edge proxy. */
export const proxyTrustEnvironment = {
  /** Where the proxies connect from: `loopback`, `private`, addresses and networks (CIDR), separated by commas; `none` trusts no proxy. */
  API_TRUSTED_PROXIES: trustedEntriesSchema,
  /** How many trusted proxies are in front of the API (the edge proxy, and a CDN before it makes two); never more than there are. */
  API_PROXY_HOPS: z.coerce.number().int().min(1).max(MAX_HOPS).default(1)
}

/** The trust of an environment that `proxyTrustEnvironment` checked. */
export function proxyTrustOf(environment: {
  readonly API_TRUSTED_PROXIES: readonly string[]
  readonly API_PROXY_HOPS: number
}): ProxyTrust {
  const proxies = new BlockList()
  for (const { address, type, prefix } of environment.API_TRUSTED_PROXIES.flatMap((entry) => rulesOf(entry) ?? [])) {
    if (prefix === undefined) {
      proxies.addAddress(address, type)
    } else {
      proxies.addSubnet(address, prefix, type)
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
