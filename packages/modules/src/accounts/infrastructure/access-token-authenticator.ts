import { createHash, timingSafeEqual } from 'node:crypto'
import type { Authenticator } from '../application/authenticator.js'

/** The shortest access token taken: a short one could be guessed. */
export const SHORTEST_ACCESS_TOKEN = 32

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const digestOf = (value: string): Buffer => createHash('sha256').update(value).digest()

/**
 * The users' access tokens of the environment, `<user id>:<token>` separated by commas, until the identity provider comes (12.1). Tokens
 * are compared by their digests in constant time; with none configured, every request is refused.
 */
export class AccessTokenAuthenticator implements Authenticator {
  private readonly entries: readonly { readonly userId: string; readonly digest: Buffer }[]

  constructor(configured: string) {
    this.entries = configured
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0)
      .map((entry) => {
        const separator = entry.indexOf(':')
        const userId = entry.slice(0, separator)
        const token = entry.slice(separator + 1)
        if (separator < 0 || !UUID.test(userId) || token.length < SHORTEST_ACCESS_TOKEN) {
          throw new Error(
            `An access token must be "<user id>:<token>" with a UUID and a token of ${String(SHORTEST_ACCESS_TOKEN)} characters or more`
          )
        }
        return { userId, digest: digestOf(token) }
      })
  }

  userIdOf(credential: string): string | null {
    const digest = digestOf(credential)
    // Every entry is compared, so the time does not tell which one matched
    let found: string | null = null
    for (const entry of this.entries) if (timingSafeEqual(entry.digest, digest)) found = entry.userId
    return found
  }
}
