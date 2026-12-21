import { createHash, randomBytes } from 'node:crypto'

// The one-time code of a link to the service's Telegram bot (record 0013): 128 random bits in the letters of a `start` parameter.

/** How long a link waits for its Start. */
export const LINK_LIFETIME_MS = 10 * 60_000

export const newLinkCode = (): string => randomBytes(16).toString('base64url')

/** The store keeps a code's digest only. */
export const digestOfCode = (code: string): string => createHash('sha256').update(code).digest('hex')

export const linkOf = (botName: string, code: string): string => `https://t.me/${botName}?start=${code}`
