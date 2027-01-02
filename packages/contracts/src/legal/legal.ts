import { z } from 'zod'

// The legal pages (tasks 14.5 and 14.11): the terms of use, the privacy policy and the cookie notice, each with versions. The first version of
// each is the website's content file (its version is here, and a test holds the two together); a later one is published by an admin with
// `legal.manage`, kept for good, and takes effect at the time it names. A user accepts the terms and the privacy policy in force.

/** The legal pages: the first two are accepted by a user, the cookie notice is told and kept. */
export const LEGAL_DOCUMENT = { Terms: 'terms', Privacy: 'privacy', Cookies: 'cookies' } as const

export type LegalDocument = (typeof LEGAL_DOCUMENT)[keyof typeof LEGAL_DOCUMENT]

export const LEGAL_DOCUMENTS = Object.values(LEGAL_DOCUMENT)

/** The pages a user accepts at sign-up, and again when a new version takes effect. */
export const ACCEPTED_LEGAL_DOCUMENTS = [LEGAL_DOCUMENT.Terms, LEGAL_DOCUMENT.Privacy] as const

export type AcceptedLegalDocument = (typeof ACCEPTED_LEGAL_DOCUMENTS)[number]

/** Whether users accept a page (the cookie notice is only told). */
export const isAcceptedLegalDocument = (document: LegalDocument): document is AcceptedLegalDocument =>
  ACCEPTED_LEGAL_DOCUMENTS.some((accepted) => accepted === document)

/**
 * The first version of each page: the day its content file took effect. It is in force until an admin publishes a later one, whose text the
 * store keeps; a new content file gets a new version here (a test holds the two together).
 */
export const LEGAL_VERSIONS: Readonly<Record<LegalDocument, string>> = {
  [LEGAL_DOCUMENT.Terms]: '2027-01-01',
  [LEGAL_DOCUMENT.Privacy]: '2027-01-02',
  [LEGAL_DOCUMENT.Cookies]: '2026-12-23'
}

/** The moment a content file's version took effect: the start of its day, in UTC. */
export const baselineEffectiveAt = (document: LegalDocument): string => `${LEGAL_VERSIONS[document]}T00:00:00.000Z`

const versionsSchema = z.object({ terms: z.string(), privacy: z.string(), cookies: z.string() })

/** The longest summary of what a version changed, in each language. */
export const LONGEST_LEGAL_SUMMARY = 500

/** How far ahead a version may be scheduled. */
export const LEGAL_SCHEDULE_DAYS = 90

const legalLine = (longest: number): z.ZodString => z.string().trim().min(1).max(longest)

/** The text of a legal page in one language: a title, a lead and sections of paragraphs and items. */
export const legalTextSchema = z.object({
  title: legalLine(200),
  lead: legalLine(2000),
  sections: z
    .array(
      z.object({
        heading: legalLine(200),
        paragraphs: z.array(legalLine(5000)).max(40).optional(),
        items: z.array(legalLine(2000)).max(40).optional()
      })
    )
    .min(1)
    .max(40)
})

/**
 * The texts of a version: Ukrainian and English, and each of the other languages where there is a text in it (I-91, 26.5), which the page then
 * shows to a person who reads it; a person who reads one with none sees the text of another, in the one order of the service (`textInLanguage`).
 */
export const legalTextsSchema = z.object({
  uk: legalTextSchema,
  en: legalTextSchema,
  ru: legalTextSchema.optional(),
  fr: legalTextSchema.optional(),
  de: legalTextSchema.optional(),
  pl: legalTextSchema.optional()
})

const legalSummaryLine = z.string().trim().min(1).max(LONGEST_LEGAL_SUMMARY)

/** What a version changed, in each language: the words the users are told (the notification of 15.1); Ukrainian and English always, the others where written. */
export const legalSummarySchema = z.object({
  uk: legalSummaryLine,
  en: legalSummaryLine,
  ru: legalSummaryLine.optional(),
  fr: legalSummaryLine.optional(),
  de: legalSummaryLine.optional(),
  pl: legalSummaryLine.optional()
})

/** A page's version in force: its number, when it took effect, and its text; the text is none for the first version, which is the website's content file. */
export const legalPageSchema = z.object({
  document: z.enum(LEGAL_DOCUMENTS),
  version: z.string(),
  effectiveAt: z.iso.datetime(),
  texts: legalTextsSchema.nullable()
})

/** A new version of a page: its texts and the summary of what changed, and when it takes effect (now when none; not before the newest version, and within 90 days). */
export const publishLegalSchema = z.strictObject({
  texts: legalTextsSchema,
  summary: legalSummarySchema,
  effectiveAt: z.iso.datetime().optional(),
  /** The box "Also by email" (I-253): none follows the switch of the emails to every user; the choice holds for the cancellation of the version too. */
  alsoByEmail: z.boolean().optional()
})

export const legalPublishedSchema = z.object({
  document: z.enum(LEGAL_DOCUMENTS),
  version: z.string(),
  effectiveAt: z.iso.datetime()
})

export const LEGAL_VERSION_STATUS = { InForce: 'in_force', Scheduled: 'scheduled', Replaced: 'replaced' } as const

/** One version of a page as the admin area lists it. `publishedAt` and `summary` are none for the first version, which came with the website. */
export const legalVersionSchema = z.object({
  version: z.string(),
  effectiveAt: z.iso.datetime(),
  publishedAt: z.iso.datetime().nullable(),
  summary: legalSummarySchema.nullable(),
  status: z.enum(LEGAL_VERSION_STATUS),
  /** The users who accepted this version: none for a page users do not accept. */
  acceptedBy: z.number().int().nonnegative()
})

export const legalAdminSchema = z.object({
  /** The accounts that are asked to accept: those not blocked or being deleted. */
  activeUsers: z.number().int().nonnegative(),
  documents: z.array(
    z.object({
      document: z.enum(LEGAL_DOCUMENTS),
      /** Whether a user accepts this page. */
      accepted: z.boolean(),
      /** Newest first. */
      versions: z.array(legalVersionSchema)
    })
  )
})

export const legalCancelledSchema = z.object({ cancelled: z.literal(true) })

/** Who answers for the service: set by the deployment, never in the repository. The postal `address` is optional: none when the deployment sets none. */
export const legalOwnerSchema = z.object({ name: z.string(), address: z.string().nullable(), email: z.string() })

/**
 * What the legal pages say of who answers for the service, and the versions in force. `owner` is none while the deployment has not set the
 * details: the pages then say that the service is not open yet, and no new person can sign up. `support` is the address of support (task
 * 18.8), the one place that every page reads it from: the deployment's own, else the contact of the legal pages, none where neither is set.
 */
export const legalNoticeSchema = z.object({
  owner: legalOwnerSchema.nullable(),
  support: z.string().nullable(),
  versions: versionsSchema
})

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
  document: z.enum(ACCEPTED_LEGAL_DOCUMENTS),
  version: z.string(),
  acceptedAt: z.iso.datetime()
})

/** What the page that asks for the acceptance checks before it sends it: the box is ticked. The route itself takes no body. */
export const acceptLegalSchema = z.strictObject({ acceptsTerms: z.literal(true) })

export type LegalText = z.infer<typeof legalTextSchema>
export type LegalTexts = z.infer<typeof legalTextsSchema>
export type LegalSummary = z.infer<typeof legalSummarySchema>
export type LegalPageVersion = z.infer<typeof legalPageSchema>
export type PublishLegal = z.infer<typeof publishLegalSchema>
export type LegalPublished = z.infer<typeof legalPublishedSchema>
export type LegalVersionStatus = (typeof LEGAL_VERSION_STATUS)[keyof typeof LEGAL_VERSION_STATUS]
export type LegalVersion = z.infer<typeof legalVersionSchema>
export type LegalAdmin = z.infer<typeof legalAdminSchema>
export type LegalCancelled = z.infer<typeof legalCancelledSchema>
export type LegalOwner = z.infer<typeof legalOwnerSchema>
export type LegalNotice = z.infer<typeof legalNoticeSchema>
export type LegalAcceptance = z.infer<typeof legalAcceptanceSchema>
export type AcceptedLegal = z.infer<typeof acceptedLegalSchema>
export type AcceptLegal = z.infer<typeof acceptLegalSchema>
