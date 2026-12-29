/** What is kept of a document of the words of the website. */
export interface SiteDocumentRecord {
  readonly key: string
  /** As it was saved; what no longer parses is the use case's to ignore. */
  readonly document: unknown
  readonly changedAt: Date
  readonly changedBy: string | null
}

/** The documents of the words of the website (task 14.10), one row each; a document with no row shows what the web app ships with. */
export interface SiteDocuments {
  all(): Promise<SiteDocumentRecord[]>
  /** Keeps a document over what was kept under its key. */
  save(record: SiteDocumentRecord): Promise<void>
  /**
   * Keeps a document over the one that holds `revision` in its own `revision` field, or as the document's first when `revision` is null; false
   * when another save came first, so that two admins who save at once do not lose each other's change. A record that goes `alongside` is kept in the
   * same transaction and only when the first is.
   */
  saveIfRevision(record: SiteDocumentRecord, revision: number | null, alongside?: SiteDocumentRecord): Promise<boolean>
  /** The emails of the admins by their ids, for those whose account is still there. */
  emailsOf(ids: readonly string[]): Promise<ReadonlyMap<string, string | null>>
}

/** The keys of the documents. */
export const SITE_DOCUMENT = {
  LandingTexts: 'texts:landing',
  SocialProjectTexts: 'texts:social-project',
  Questions: 'questions',
  Testimonials: 'testimonials',
  Samples: 'samples',
  IntroVideos: 'intro-videos',
  IntroVideoPlaces: 'intro-video-places'
} as const
