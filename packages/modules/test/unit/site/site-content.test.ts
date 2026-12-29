import {
  CONTENT_ACCESS,
  CONTENT_KEY,
  SITE_TEXT_SCOPE,
  type ContentAccess,
  type SiteTestimonial
} from '@quaerentor/contracts'
import type { Logger } from '@quaerentor/kernel'
import type { FileStorage } from '../../../src/accounts/index.js'
import {
  PhotoRefused,
  SiteContent,
  SiteContentHidden,
  TextOutsideGroup
} from '../../../src/site/application/site-content.js'
import type { SiteDocumentRecord, SiteDocuments } from '../../../src/site/application/site-documents.js'

const AT = new Date('2026-12-23T12:00:00Z')
const ADMIN = '00000000-0000-4000-8000-0000000000aa'
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]).toString('base64')
const PHOTO = /^site\/[0-9a-f-]{36}\.jpg$/

class MemoryDocuments implements SiteDocuments {
  records: SiteDocumentRecord[] = []
  unreadable = false
  namesUnreadable = false

  all(): Promise<SiteDocumentRecord[]> {
    return this.unreadable ? Promise.reject(new Error('down')) : Promise.resolve([...this.records])
  }

  save(record: SiteDocumentRecord): Promise<void> {
    this.records = [...this.records.filter(({ key }) => key !== record.key), record]
    return Promise.resolve()
  }

  saveIfRevision(): Promise<boolean> {
    return Promise.resolve(false)
  }

  emailsOf(ids: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
    return this.namesUnreadable
      ? Promise.reject(new Error('down'))
      : Promise.resolve(new Map(ids.map((id) => [id, 'admin@example.com'])))
  }
}

class MemoryFiles implements FileStorage {
  readonly keeps = true
  kept = new Map<string, Uint8Array>()
  undeletable = false

  put(key: string, bytes: Uint8Array): Promise<void> {
    this.kept.set(key, bytes)
    return Promise.resolve()
  }

  get(key: string): Promise<Uint8Array | null> {
    return Promise.resolve(this.kept.get(key) ?? null)
  }

  putStream(): Promise<void> {
    return Promise.reject(new Error('not used'))
  }

  read(): Promise<null> {
    return Promise.resolve(null)
  }

  size(): Promise<number | null> {
    return Promise.resolve(null)
  }

  delete(key: string): Promise<void> {
    if (this.undeletable) return Promise.reject(new Error('no'))
    this.kept.delete(key)
    return Promise.resolve()
  }
}

describe('the words of the website that admins edit (task 14.10)', () => {
  let documents: MemoryDocuments
  let files: MemoryFiles
  let access: ContentAccess
  let warnings: string[]
  let content: SiteContent

  beforeEach(() => {
    documents = new MemoryDocuments()
    files = new MemoryFiles()
    access = { entries: [] }
    warnings = []
    const logger: Logger = {
      debug: () => undefined,
      info: () => undefined,
      warn: (_fields, message) => void warnings.push(message),
      error: () => undefined
    }
    content = new SiteContent(documents, files, { accessFor: () => Promise.resolve(access) }, { now: () => AT }, logger)
  })

  it('says no words while nothing is set, and is an error when the store cannot be read, which the web app does not keep', async () => {
    expect(await content.wordsOf(SITE_TEXT_SCOPE.Landing, undefined)).toEqual({
      texts: {},
      questions: null,
      testimonials: null,
      samplesHidden: [],
      introVideos: [],
      introPlaces: []
    })
    documents.unreadable = true
    await expect(content.wordsOf(SITE_TEXT_SCOPE.Landing, undefined)).rejects.toThrow('down')
    await expect(content.content()).rejects.toThrow('down')
  })

  it('keeps the texts of a group apart from the other’s, and drops a key that left its group', async () => {
    await content.saveTexts(SITE_TEXT_SCOPE.Landing, { 'Landing.how.title': { en: 'A' } }, ADMIN)
    await content.saveTexts(SITE_TEXT_SCOPE.SocialProject, { 'SocialProject.lead': { en: 'B' } }, ADMIN)
    documents.records = documents.records.map((record) =>
      record.key === 'texts:landing'
        ? { ...record, document: { 'Landing.how.title': { en: 'A' }, 'Cabinet.title': { en: 'Not landing' } } }
        : record
    )

    expect((await content.wordsOf(SITE_TEXT_SCOPE.Landing, undefined)).texts).toEqual({
      'Landing.how.title': { en: 'A' }
    })
    const editor = await content.content()
    expect(editor.socialProject.texts).toEqual({ 'SocialProject.lead': { en: 'B' } })
    expect(editor.changes.landing).toEqual({
      changedAt: AT.toISOString(),
      changedBy: { id: ADMIN, email: 'admin@example.com' }
    })
    expect(editor.changes.questions).toBeNull()
  })

  it('refuses a key that is not of the group as a whole, and keeps nothing', async () => {
    await expect(
      content.saveTexts(
        SITE_TEXT_SCOPE.Landing,
        { 'Landing.how.title': { en: 'A' }, 'SocialProject.lead': { en: 'B' } },
        ADMIN
      )
    ).rejects.toThrow(TextOutsideGroup)
    expect(documents.records).toEqual([])
  })

  it('tells the social project’s words to those who may open that page only', async () => {
    await content.saveTexts(SITE_TEXT_SCOPE.SocialProject, { 'SocialProject.lead': { en: 'B' } }, ADMIN)

    await expect(content.wordsOf(SITE_TEXT_SCOPE.SocialProject, 'secret')).rejects.toThrow(SiteContentHidden)
    access = { entries: [{ key: CONTENT_KEY.SocialProject, access: CONTENT_ACCESS.Preview }] }
    expect((await content.wordsOf(SITE_TEXT_SCOPE.SocialProject, 'secret')).texts).toEqual({
      'SocialProject.lead': { en: 'B' }
    })
  })

  it('shows the shipped words for a document that no longer parses, and says so', async () => {
    documents.records = [
      { key: 'questions', document: { entries: 5 }, changedAt: AT, changedBy: null },
      { key: 'texts:landing', document: [], changedAt: AT, changedBy: null }
    ]

    const words = await content.wordsOf(SITE_TEXT_SCOPE.Landing, undefined)

    expect(words).toEqual({
      texts: {},
      questions: null,
      testimonials: null,
      samplesHidden: [],
      introVideos: [],
      introPlaces: []
    })
    expect(warnings).toHaveLength(2)
  })

  it('does not fail a save because the author’s email cannot be read', async () => {
    documents.namesUnreadable = true

    const change = await content.saveQuestions(null, ADMIN)

    expect(change.changedBy).toEqual({ id: ADMIN, email: null })
  })

  it('keeps a photo of a JPEG of the size an avatar may be, under a new key each time, and serves it by its name', async () => {
    const first = await content.uploadPhoto(JPEG)
    const second = await content.uploadPhoto(JPEG)
    expect(first.key).toMatch(PHOTO)
    expect(second.key).not.toBe(first.key)

    expect(await content.photo(first.key.slice('site/'.length))).toEqual(Buffer.from(JPEG, 'base64'))
    expect(await content.photo('nothing.jpg')).toBeNull()
    expect(await content.photo('../avatars/x.jpg')).toBeNull()
  })

  it('refuses what is not a JPEG, and a JPEG too large', async () => {
    await expect(content.uploadPhoto(Buffer.from('plain').toString('base64'))).rejects.toThrow(PhotoRefused)
    await expect(content.uploadPhoto(Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64'))).rejects.toThrow(
      PhotoRefused
    )
    const large = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(64 * 1024)]).toString('base64')
    await expect(content.uploadPhoto(large)).rejects.toThrow(PhotoRefused)
    expect(files.kept.size).toBe(0)
  })

  it('deletes the photos that no testimonial keeps any more, and only those, and logs a file it could not delete', async () => {
    const kept = (await content.uploadPhoto(JPEG)).key
    const dropped = (await content.uploadPhoto(JPEG)).key
    const person = (photo: string | null): SiteTestimonial => ({
      name: { uk: 'А', en: 'A' },
      text: { uk: 'Б', en: 'B' },
      photo
    })
    await content.saveTestimonials([person(kept), person(dropped)], ADMIN)

    await content.saveTestimonials([person(kept)], ADMIN)
    expect([...files.kept.keys()]).toEqual([kept])

    files.undeletable = true
    await content.saveTestimonials(null, ADMIN)
    expect(files.kept.has(kept)).toBe(true)
    expect(warnings).toEqual(['A photo of a testimonial that was replaced was not deleted'])
  })
})
