import { REDACTED, secretCleaner } from '@quaerentor/kernel'

// The cleaning of the last posts of a public bot (25.4), which stay as they were: a post is written by a model from what the bot read, so what has the form
// of a key, an email or the name of a channel is cleaned, and an address is cut to its host. The texts of the bot's own settings are not cleaned (I-193).


const clean = secretCleaner()
/** Keys of other providers than the kernel's cleaner knows, which a user may paste into a word or a query. */
const OTHER_KEYS = [
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\b(?:api[_-]?key|key|token|secret|password|passwd|auth)=[^\s&]+/gi
]
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
/** A name of a channel or a person of Telegram, which would name the author's channel. */
const HANDLE = /(?<![\w@.])@[A-Za-z][A-Za-z0-9_]{3,31}\b/g
/** An address of a text a user typed: with a scheme or none (`//host/..`), a link of Telegram, or a host with a path or a query. */
const ADDRESS = /(?:[a-z][a-z0-9+.-]*:\/\/|\/\/)\S+|\btg:\S*|\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?[/?#]\S*/gi
const TELEGRAM_HOST = /(?:^|\.)(?:t\.me|telegram\.(?:me|dog))$/i

/** The place that an address of a text stands for: its host and nothing else, as the path, the query and the userinfo may hold a key. */
function hostOf(address: string): string {
  if (/^tg:/i.test(address)) return 't.me'
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address.replace(/^\/\//, '')}`
  const host = URL.parse(withScheme)?.hostname ?? ''
  if (host === '') return '[link]'
  // A link of Telegram names a channel, in its path or in its subdomain
  return TELEGRAM_HOST.test(host) ? 't.me' : host.replace(/^www\./, '')
}

/** A text with what has the form of a key replaced: the kernel's cleaner, and the keys of the providers it does not know. */
export const withoutKeys = (text: string): string =>
  OTHER_KEYS.reduce((cleaned, key) => cleaned.replace(key, REDACTED), clean(text))

/**
 * A text of a post as the public may read it: what has the form of a key, an email or the name of a channel is cleaned, and an address in
 * it is cut to its host. No address of a post is ever shown whole.
 */
export function publicText(text: string): string {
  return withoutKeys(text).replace(ADDRESS, hostOf).replace(EMAIL, '[email]').replace(HANDLE, '[handle]')
}

