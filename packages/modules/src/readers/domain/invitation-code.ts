import { createHash, randomBytes } from 'node:crypto'

// The code of an invitation link (phase 27): 256 random bits in the letters of a `start` parameter. It opens nothing but becoming a reader.

const CODE_BYTES = 32
/** The letters of 32 bytes in base64url. A one-time code of a user's own joining is 16 bytes, 22 letters, so the two are told apart by their length. */
export const INVITATION_CODE_LENGTH = Math.ceil((CODE_BYTES * 8) / 6)

const LETTERS = /^[A-Za-z0-9_-]+$/

export const newInvitationCode = (): string => randomBytes(CODE_BYTES).toString('base64url')

/** Whether a `start` parameter has the form of an invitation code; whether a link has it is for the store to say. */
export const isInvitationCode = (code: string): boolean => code.length === INVITATION_CODE_LENGTH && LETTERS.test(code)

/** The store finds a link by the digest of its code. */
export const digestOfInvitation = (code: string): string => createHash('sha256').update(code).digest('hex')

/** The address that opens the service's bot in Telegram with the code as Start's parameter. */
export const telegramAddressOf = (botName: string, code: string): string => `https://t.me/${botName}?start=${code}`

/**
 * The address of the website's page of an invitation (task 27.5), which opens the bot in Telegram by itself: `/<language>/invite/<code>` under the
 * site's address. The one place that makes it, so that the page's route and the link that is copied cannot part.
 */
export const siteAddressOf = (siteUrl: string, language: string, code: string): string =>
  `${siteUrl.replace(/\/+$/, '')}/${language}/invite/${code}`
