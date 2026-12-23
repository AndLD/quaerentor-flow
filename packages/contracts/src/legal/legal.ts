import { z } from 'zod'

// The legal pages (task 14.5): the terms of use and the privacy policy, each with the version a user accepts. The texts are the website's;
// the versions are here, so that the API stores the version an acceptance was of and the website shows the same one.

/** The legal pages a user accepts at sign-up. */
export const LEGAL_DOCUMENT = { Terms: 'terms', Privacy: 'privacy' } as const

export type LegalDocument = (typeof LEGAL_DOCUMENT)[keyof typeof LEGAL_DOCUMENT]

export const LEGAL_DOCUMENTS = Object.values(LEGAL_DOCUMENT)

/**
 * The version in force of each page: the day it took effect. A new text gets a new version here and in its content files (a test holds
 * the two together), and every user is asked to accept it again.
 */
export const LEGAL_VERSIONS: Readonly<Record<LegalDocument, string>> = {
  [LEGAL_DOCUMENT.Terms]: '2026-12-22',
  [LEGAL_DOCUMENT.Privacy]: '2026-12-23'
}

const versionsSchema = z.object({ terms: z.string(), privacy: z.string() })

/** Who answers for the service: set by the deployment, never in the repository. The postal `address` is optional: none when the deployment sets none. */
export const legalOwnerSchema = z.object({ name: z.string(), address: z.string().nullable(), email: z.string() })

/**
 * What the legal pages say of who answers for the service, and the versions in force. `owner` is none while the deployment has not set the
 * details: the pages then say that the service is not open yet, and no new person can sign up.
 */
export const legalNoticeSchema = z.object({ owner: legalOwnerSchema.nullable(), versions: versionsSchema })

/**
 * Whether the signed-in user accepted the versions in force. `published` is false while the owner is not named: there is nothing to accept
 * then, and no one is asked to.
 */
export const legalAcceptanceSchema = z.object({
  accepted: z.boolean(),
  published: z.boolean(),
  versions: versionsSchema
})

/** One acceptance a user made: which page, the version of it, and when. It is in the user's data export and on the user's page of the admin area. */
export const acceptedLegalSchema = z.object({
  document: z.enum(LEGAL_DOCUMENTS),
  version: z.string(),
  acceptedAt: z.iso.datetime()
})

/** What the page that asks for the acceptance checks before it sends it: the box is ticked. The route itself takes no body. */
export const acceptLegalSchema = z.strictObject({ acceptsTerms: z.literal(true) })

export type LegalOwner = z.infer<typeof legalOwnerSchema>
export type LegalNotice = z.infer<typeof legalNoticeSchema>
export type LegalAcceptance = z.infer<typeof legalAcceptanceSchema>
export type AcceptedLegal = z.infer<typeof acceptedLegalSchema>
export type AcceptLegal = z.infer<typeof acceptLegalSchema>
