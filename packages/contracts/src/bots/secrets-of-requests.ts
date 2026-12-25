import { FIXED_ITEM_KIND } from './configuration-terms.js'
import { secretNamesOf } from './schema-parts.js'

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
