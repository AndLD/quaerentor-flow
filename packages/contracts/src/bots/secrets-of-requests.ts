import { FIXED_ITEM_KIND } from './configuration-terms.js'
import { secretNamesOf, withDatesOfExample } from './schema-parts.js'

// Which secrets a bot's data requests use (I-196). The names are all that a configuration holds of a secret: the value is kept apart, so that a
// copy or a snapshot of the settings never carries it. A page that shows a bot's requests publicly (I-193) lists the names with these.

/** The parts of a request that a user edits, and in which a variable `{secret:NAME}` may stand. */
interface RequestParts {
  readonly url: string
  readonly query: Readonly<Record<string, string>>
  readonly body?: Readonly<Record<string, string>> | undefined
  readonly headers: Readonly<Record<string, string>>
}

/** The names of the secrets that a request uses in its address, query, headers and body, each once, in order of first use. */
export function secretNamesOfRequest({ url, query, body, headers }: RequestParts): string[] {
  const texts = [url, ...Object.values(query), ...Object.values(headers), ...Object.values(body ?? {})]
  return [...new Set(texts.flatMap(secretNamesOf))]
}

/** A request of a fixed item that uses a secret. */
export interface SecretUse {
  readonly name: string
  readonly itemId: string
  readonly requestId: string
}

/** What the fixed items of a configuration's topics use of the bot's secrets: one entry for each name and request that uses it. */
export function secretUsesOf(configuration: {
  readonly topics: readonly {
    readonly fixedItems: readonly (
      | { readonly kind: typeof FIXED_ITEM_KIND.Search }
      | {
          readonly kind: typeof FIXED_ITEM_KIND.Api
          readonly id: string
          readonly requests: readonly (RequestParts & { readonly id: string })[]
        }
    )[]
  }[]
}): SecretUse[] {
  return configuration.topics.flatMap((topic) =>
    topic.fixedItems.flatMap((item) =>
      item.kind === FIXED_ITEM_KIND.Api
        ? item.requests.flatMap((request) =>
            secretNamesOfRequest(request).map((name) => ({ name, itemId: item.id, requestId: request.id }))
          )
        : []
    )
  )
}

/** A secret of a bot with the hosts that its value is sent to: the hosts of the requests that use it, each once, in order of first use. */
export interface SecretHosts {
  readonly name: string
  readonly hosts: readonly string[]
}

/** The host that a request's address names, with its date variables filled; none when it cannot be read (the schema refuses such an address). */
export const hostOfRequest = (url: string): string | null => URL.parse(withDatesOfExample(url))?.host ?? null

/**
 * The secrets that a configuration's requests use, each with the hosts its value goes to (I-193): a copy tells these before it asks for a value, and a
 * secret never stands in a host, so the host is the author's and not the value's. Several uses of one name make one entry.
 */
export function secretHostsOf(configuration: Parameters<typeof secretUsesOf>[0]): SecretHosts[] {
  const hosts = new Map<string, Set<string>>()
  for (const topic of configuration.topics) {
    for (const item of topic.fixedItems) {
      if (item.kind !== FIXED_ITEM_KIND.Api) continue
      for (const request of item.requests) {
        const host = hostOfRequest(request.url)
        for (const name of secretNamesOfRequest(request)) {
          const known = hosts.get(name) ?? new Set<string>()
          if (host !== null) known.add(host)
          hosts.set(name, known)
        }
      }
    }
  }
  return [...hosts].map(([name, set]) => ({ name, hosts: [...set] }))
}

/** The most origins one secret may be given for. */
export const MAX_SECRET_ORIGINS = 10

/**
 * The origin that a request's address names (its scheme, host and port, in the form a browser writes it), with its date variables filled; none when the address
 * cannot be read or is not HTTPS, which no data request may be (22.2).
 */
export function originOfRequest(url: string): string | null {
  const parsed = URL.parse(withDatesOfExample(url))
  return parsed?.protocol === 'https:' ? parsed.origin : null
}

/** Whether a text is an origin as `originOfRequest` writes it: HTTPS, a host, a port that is not the default, and nothing more. */
export const isOrigin = (text: string): boolean => URL.parse(text)?.origin === text && text.startsWith('https://')

/** A secret of a bot with the origins that the requests using it name: each once, in order of first use (22.2). */
export interface SecretOrigins {
  readonly name: string
  readonly origins: readonly string[]
}

/**
 * The secrets that a configuration's requests use, each with the origins of those requests. A request whose address has no origin (the schema refuses
 * such an address) adds none, so that its secret is bound to nothing.
 */
export function secretOriginsOf(configuration: Parameters<typeof secretUsesOf>[0]): SecretOrigins[] {
  const origins = new Map<string, Set<string>>()
  for (const topic of configuration.topics) {
    for (const item of topic.fixedItems) {
      if (item.kind !== FIXED_ITEM_KIND.Api) continue
      for (const request of item.requests) {
        const origin = originOfRequest(request.url)
        for (const name of secretNamesOfRequest(request)) {
          const known = origins.get(name) ?? new Set<string>()
          if (origin !== null) known.add(origin)
          origins.set(name, known)
        }
      }
    }
  }
  return [...origins].map(([name, set]) => ({ name, origins: [...set] }))
}
