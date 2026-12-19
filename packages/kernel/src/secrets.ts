/** What stands where a secret was cleaned from a text. */
export const REDACTED = '[redacted]'

/** A Telegram token in the address of a request (`/bot<id>:<key>`), also when the text was cut short. */
const TOKEN_IN_ADDRESS = /(?<=bot)\d+:[A-Za-z0-9_-]+/g
/** A Telegram token on its own: the bot's id, a colon and a key of 30 characters or more. */
const TOKEN = /\d{6,}:[A-Za-z0-9_-]{30,}/g
/** A key of Google's model (Gemini): AIza and 35 characters; a user's own key (record 0008). */
const GOOGLE_KEY = /AIza[0-9A-Za-z_-]{35}/g
/** A key of Tavily's search: tvly- and 20 characters or more. */
const TAVILY_KEY = /tvly-[A-Za-z0-9_-]{20,}/g
/** A signed or an encrypted token of the identity provider (a JWT or a JWE): a JSON header in base64url, and two to four parts more. */
const IDENTITY_TOKEN = /eyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*){2,4}/g
/** The password of a connection address, up to the last `@` of it; it stops at a quote, so a JSON line stays whole. */
const ADDRESS_PASSWORD = /((?:postgres(?:ql)?|rediss?|mongodb(?:\+srv)?):\/\/[^:@/\s"\\]*:)[^\s"\\]*@/g
/** A configured value shorter than this is a placeholder, and replacing it would destroy ordinary text. */
const SHORTEST_KEY = 8

/** A text with every secret in it replaced. */
export type CleanSecrets = (text: string) => string

/**
 * The one cleaning of every text that leaves a process as a log line or a stored error (the rule of 0.1.0): it replaces what has the form
 * of a Telegram token or of the password of a connection address, and every configured key.
 */
export function secretCleaner(keys: readonly string[] = []): CleanSecrets {
  const configured = keys.filter((key) => key.length >= SHORTEST_KEY)
  return (text) =>
    configured
      .reduce((cleaned, key) => cleaned.split(key).join(REDACTED), text)
      .replace(TOKEN_IN_ADDRESS, REDACTED)
      .replace(TOKEN, REDACTED)
      .replace(GOOGLE_KEY, REDACTED)
      .replace(TAVILY_KEY, REDACTED)
      .replace(IDENTITY_TOKEN, REDACTED)
      .replace(ADDRESS_PASSWORD, `$1${REDACTED}@`)
}
