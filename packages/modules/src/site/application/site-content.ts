import { randomUUID } from 'node:crypto'
import {
  CONTENT_KEY,
  LONGEST_AVATAR_BYTES,
  SITE_PHOTO_CONTENT_TYPE,
  SITE_PHOTO_NAME,
  SITE_TEXT_SCOPE,
  siteContentSchema,
  siteQuestionsSchema,
  siteSamplesSchema,
  sitePhotoKeyOf,
  siteTestimonialsSchema,
  siteTextScopeOf,
  siteTextsSchema,
  type ContentAccess,
  type SiteChange,
  type SiteContent as SiteContentAnswer,
  type SiteQuestion,
  type SiteSamples,
  type SiteTestimonial,
  type SiteTextScope,
  type SiteTexts,
  type SiteWords
} from '@quaerentor/contracts'
import type { Clock, Logger } from '@quaerentor/kernel'
import type { FileStorage } from '../../accounts/index.js'
import { publicIntroVideosOf } from './intro-videos.js'
import { SITE_DOCUMENT, type SiteDocumentRecord, type SiteDocuments } from './site-documents.js'
import { VideoShapes } from './video-shapes.js'

/** The token of `SiteContent` among the providers. */
export const SITE_CONTENT = Symbol('SiteContent')

/** The group asked for is the social project's, and the person who asks may not open that page: to them it does not exist. */
export class SiteContentHidden extends Error {
  constructor() {
    super('No such content')
    this.name = 'SiteContentHidden'
  }
}

/** A text is set under a key that is not one of the group it is saved to. */
export class TextOutsideGroup extends Error {
  constructor(readonly key: string) {
    super(`The key ${key} is not a text of this group`)
    this.name = 'TextOutsideGroup'
  }
}

/** The picture is not a JPEG of the size a photo may be. */
export class PhotoRefused extends Error {
  constructor() {
    super('The picture is not a JPEG of the size a photo may be')
    this.name = 'PhotoRefused'
  }
}

/** The use case's view of what decides who may open the social project's page. */
export interface ContentGate {
  accessFor(secret: string | undefined): Promise<ContentAccess>
}

const TEXTS_OF: Readonly<Record<SiteTextScope, string>> = {
  [SITE_TEXT_SCOPE.Landing]: SITE_DOCUMENT.LandingTexts,
  [SITE_TEXT_SCOPE.SocialProject]: SITE_DOCUMENT.SocialProjectTexts
}

/** A JPEG begins with these bytes. */
const JPEG_START = [0xff, 0xd8, 0xff]

/** The bytes of a photo sent as base64, when it is a JPEG of at most the size of an avatar; else a `PhotoRefused`. */
function photoBytesOf(image: string): Buffer {
  const bytes = Buffer.from(image, 'base64')
  if (bytes.length > LONGEST_AVATAR_BYTES || !JPEG_START.every((byte, place) => bytes[place] === byte)) {
    throw new PhotoRefused()
  }
  return bytes
}

/**
 * The words of the website that an admin edits (task 14.10). Nothing is cached here: every call reads the store, and the web app caches what it
 * is told, for as long as it chooses. A document that no longer parses is what the web app ships with.
 */
export class SiteContent {
  private readonly shapes: VideoShapes

  constructor(
    private readonly documents: SiteDocuments,
    private readonly files: FileStorage,
    private readonly gate: ContentGate,
    private readonly clock: Clock,
    private readonly logger: Logger
  ) {
    this.shapes = new VideoShapes(files, logger)
  }

  /**
   * The words of a group for the website. The social project's are told to those who may open that page only, whom the content's visibility
   * decides (task 14.14); to anyone else the group does not exist.
   */
  async wordsOf(scope: SiteTextScope, secret: string | undefined): Promise<SiteWords> {
    if (scope === SITE_TEXT_SCOPE.SocialProject) {
      const { entries } = await this.gate.accessFor(secret)
      if (!entries.some(({ key }) => key === CONTENT_KEY.SocialProject)) throw new SiteContentHidden()
    }
    // A store that cannot be read is an error, not empty words: the web app keeps an answer, and would keep the shipped texts for it
    const records = await this.documents.all().catch((error: unknown) => {
      this.logger.error({ error: String(error) }, 'The words of the website could not be read')
      throw error
    })
    const isLanding = scope === SITE_TEXT_SCOPE.Landing
    return {
      texts: this.textsOf(scope, records),
      questions: isLanding ? this.listOf(records, SITE_DOCUMENT.Questions, siteQuestionsSchema) : null,
      testimonials: isLanding ? this.listOf(records, SITE_DOCUMENT.Testimonials, siteTestimonialsSchema) : null,
      samplesHidden: isLanding ? this.samplesHiddenOf(records) : [],
      ...(isLanding ? await this.introOf(records) : { introVideos: [], introPlaces: [] })
    }
  }

  /** Everything as the editor of the admin area starts from; a store that cannot be read is an error here, the admin area's to show. */
  async content(): Promise<SiteContentAnswer> {
    const records = await this.documents.all()
    const emails = await this.emailsOf(records)
    const changeOf = (key: string): SiteChange | null =>
      changeOfRecord(
        records.find((record) => record.key === key),
        emails
      )
    return siteContentSchema.parse({
      landing: {
        texts: this.textsOf(SITE_TEXT_SCOPE.Landing, records),
        questions: this.listOf(records, SITE_DOCUMENT.Questions, siteQuestionsSchema),
        testimonials: this.listOf(records, SITE_DOCUMENT.Testimonials, siteTestimonialsSchema),
        samplesHidden: this.samplesHiddenOf(records),
        ...(await this.introOf(records))
      },
      socialProject: { texts: this.textsOf(SITE_TEXT_SCOPE.SocialProject, records) },
      changes: {
        landing: changeOf(SITE_DOCUMENT.LandingTexts),
        socialProject: changeOf(SITE_DOCUMENT.SocialProjectTexts),
        questions: changeOf(SITE_DOCUMENT.Questions),
        testimonials: changeOf(SITE_DOCUMENT.Testimonials),
        samples: changeOf(SITE_DOCUMENT.Samples)
      }
    })
  }

  /** Replaces the texts of a group; a key that is not of the group is refused as a whole. */
  async saveTexts(scope: SiteTextScope, texts: SiteTexts, adminId: string): Promise<SiteChange> {
    for (const key of Object.keys(texts)) {
      if (siteTextScopeOf(key) !== scope) throw new TextOutsideGroup(key)
    }
    return this.save(TEXTS_OF[scope], texts, adminId)
  }

  async saveQuestions(entries: SiteQuestion[] | null, adminId: string): Promise<SiteChange> {
    return this.save(SITE_DOCUMENT.Questions, { entries }, adminId)
  }

  /** Replaces the list of the landing page's samples that are hidden (task 25.8); an empty list shows them all. */
  async saveSamples(samples: SiteSamples, adminId: string): Promise<SiteChange> {
    return this.save(SITE_DOCUMENT.Samples, samples, adminId)
  }

  /** Replaces the testimonials; a photo that none keeps any more is deleted once the new list is kept, and a file that cannot be deleted is only logged. */
  async saveTestimonials(entries: SiteTestimonial[] | null, adminId: string): Promise<SiteChange> {
    const before = this.photosOf(await this.recordsOrNone())
    const change = await this.save(SITE_DOCUMENT.Testimonials, { entries }, adminId)
    const kept = new Set((entries ?? []).flatMap(({ photo }) => (photo === null ? [] : [photo])))
    await Promise.all(
      before
        .filter((key) => !kept.has(key))
        .map((key) =>
          this.files.delete(key).catch((error: unknown) => {
            this.logger.warn({ error: String(error) }, 'A photo of a testimonial that was replaced was not deleted')
          })
        )
    )
    return change
  }

  /** Keeps a photo under a new key each time, so that no cache shows an old one; a `PhotoRefused` for what is not a JPEG of the size. */
  async uploadPhoto(image: string): Promise<{ key: string }> {
    const bytes = photoBytesOf(image)
    const key = sitePhotoKeyOf(`${randomUUID()}.jpg`)
    await this.files.put(key, bytes, SITE_PHOTO_CONTENT_TYPE)
    return { key }
  }

  /** The bytes of the photo a name of the path stands for, or nothing when the name is no photo's or the file is not there. */
  async photo(name: string): Promise<Uint8Array | null> {
    return SITE_PHOTO_NAME.test(name) ? this.files.get(sitePhotoKeyOf(name)) : null
  }

  private async save(key: string, document: unknown, adminId: string): Promise<SiteChange> {
    const record: SiteDocumentRecord = { key, document, changedAt: this.clock.now(), changedBy: adminId }
    await this.documents.save(record)
    return changeOfRecord(record, await this.emailsOf([record])) as SiteChange
  }

  /** The intro videos that a place shows, with the shape of each that was kept without one, and what each language shows on each device. */
  private async introOf(
    records: readonly SiteDocumentRecord[]
  ): Promise<Pick<SiteWords, 'introVideos' | 'introPlaces'>> {
    const { introVideos, introPlaces } = publicIntroVideosOf(records, this.logger)
    return { introVideos: await this.shapes.fill(introVideos), introPlaces }
  }

  private textsOf(scope: SiteTextScope, records: readonly SiteDocumentRecord[]): SiteTexts {
    const found = this.parsed(records, TEXTS_OF[scope], siteTextsSchema)
    return Object.fromEntries(Object.entries(found ?? {}).filter(([key]) => siteTextScopeOf(key) === scope))
  }

  private listOf<T>(
    records: readonly SiteDocumentRecord[],
    key: string,
    schema: { safeParse(value: unknown): { success: true; data: { entries: T[] | null } } | { success: false } }
  ): T[] | null {
    const found = schema.safeParse(records.find((record) => record.key === key)?.document)
    if (!found.success) {
      if (records.some((record) => record.key === key))
        this.logger.warn({ key }, 'A document of the website no longer parses: its shipped words show')
      return null
    }
    return found.data.entries
  }

  private parsed<T>(
    records: readonly SiteDocumentRecord[],
    key: string,
    schema: { safeParse(value: unknown): { success: true; data: T } | { success: false } }
  ): T | null {
    const record = records.find((each) => each.key === key)
    if (record === undefined) return null
    const found = schema.safeParse(record.document)
    if (!found.success) {
      this.logger.warn({ key }, 'A document of the website no longer parses: its shipped words show')
      return null
    }
    return found.data
  }

  /** The samples an admin hid; a document that no longer parses hides none, so that the page is as it was shipped. */
  private samplesHiddenOf(records: readonly SiteDocumentRecord[]): SiteSamples['hidden'] {
    return this.parsed(records, SITE_DOCUMENT.Samples, siteSamplesSchema)?.hidden ?? []
  }

  private photosOf(records: readonly SiteDocumentRecord[]): string[] {
    const entries = this.listOf(records, SITE_DOCUMENT.Testimonials, siteTestimonialsSchema) ?? []
    return entries.flatMap(({ photo }) => (photo === null ? [] : [photo]))
  }

  private async recordsOrNone(): Promise<SiteDocumentRecord[]> {
    try {
      return await this.documents.all()
    } catch (error) {
      this.logger.error({ error: String(error) }, 'The words of the website could not be read: the shipped ones show')
      return []
    }
  }

  /** The emails of the admins who made the changes; a name that cannot be read is no reason to fail what is answered. */
  private async emailsOf(records: readonly SiteDocumentRecord[]): Promise<ReadonlyMap<string, string | null>> {
    const ids = records.flatMap(({ changedBy }) => (changedBy === null ? [] : [changedBy]))
    return this.documents.emailsOf(ids).catch((): ReadonlyMap<string, string | null> => new Map())
  }
}

function changeOfRecord(
  record: SiteDocumentRecord | undefined,
  emails: ReadonlyMap<string, string | null>
): SiteChange | null {
  if (record === undefined) return null
  return {
    changedAt: record.changedAt.toISOString(),
    changedBy: record.changedBy === null ? null : { id: record.changedBy, email: emails.get(record.changedBy) ?? null }
  }
}
