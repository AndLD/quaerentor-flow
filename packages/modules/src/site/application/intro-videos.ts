import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import {
  INTRO_VIDEO_TYPE,
  introVideoPlacesDocumentSchema,
  introVideosDocumentSchema,
  LONGEST_INTRO_VIDEOS,
  SITE_VIDEO_FILE_NAME,
  SITE_VIDEO_FILE_SPEC,
  siteVideoContentTypeOf,
  siteVideoKeyOf,
  type AdminIntroVideos,
  type IntroLanguagePlaces,
  type IntroVideo,
  type IntroVideoDraft,
  type PublicIntroPlaces,
  type PublicIntroVideo,
  type SaveIntroPlaces,
  type SiteChange,
  type SiteLanguage,
  type SiteVideoFile,
  type SiteVideoFileKind
} from '@quaerentor/contracts'
import type { Clock, Logger } from '@quaerentor/kernel'
import { type ByteRange, type FileStorage, FileStorageUnavailable } from '../../accounts/index.js'
import { placesOf, publicIntroOf, withLegacyPlayers } from './intro-video-places.js'
import { SITE_DOCUMENT, type SiteDocumentRecord, type SiteDocuments } from './site-documents.js'
import { VideoShapes } from './video-shapes.js'

/** The token of `IntroVideos` among the providers. */
export const INTRO_VIDEOS = Symbol('IntroVideos')

/** The longest an upload may take from the first byte to the last, and the longest it may be silent: the server's own time limit is raised to the first for these requests. */
export const UPLOAD_TIME_LIMIT_MS = 15 * 60 * 1000
export const UPLOAD_SILENCE_LIMIT_MS = 60 * 1000

/** How many times a save over a document that changed meanwhile is tried again before it is given up. */
const SAVE_TRIES = 5

/** The bytes of a file that tell what it is: an MP4's box type sits at the fifth to the eighth. */
const HEAD_BYTES = 12

/** A file that is not of the type it says, or that no video may be. */
export class UploadRefused extends Error {
  constructor(reason: string) {
    super(`The file is refused: ${reason}`)
    this.name = 'UploadRefused'
  }
}

/** A file that is larger than its kind may be. */
export class UploadTooLarge extends Error {
  constructor(readonly longest: number) {
    super(`The file is larger than ${String(longest)} bytes`)
    this.name = 'UploadTooLarge'
  }
}

/** An upload that does not say how long it is. */
export class UploadLengthRequired extends Error {
  constructor() {
    super('The upload does not say how long it is')
    this.name = 'UploadLengthRequired'
  }
}

/** An upload that stopped before its end, or that was longer than it said. */
export class UploadCut extends Error {
  constructor() {
    super('The upload stopped before its end')
    this.name = 'UploadCut'
  }
}

/** The video that is named is not in the list. */
export class VideoNotFound extends Error {
  constructor() {
    super('No such video')
    this.name = 'VideoNotFound'
  }
}

/** A file that a video names is not in the storage. */
export class VideoFileMissing extends Error {
  constructor(readonly key: string) {
    super(`The file ${key} is not in the storage`)
    this.name = 'VideoFileMissing'
  }
}

/** A file that another video names, or that the list holds, is not one to name again or to throw away. */
export class VideoFileInUse extends Error {
  constructor(readonly key: string) {
    super(`The file ${key} is a file of a video of the list`)
    this.name = 'VideoFileInUse'
  }
}

export class TooManyVideos extends Error {
  constructor() {
    super(`At most ${String(LONGEST_INTRO_VIDEOS)} videos are kept`)
    this.name = 'TooManyVideos'
  }
}

/** The list changed again and again while a change was made to it. */
export class VideosChangedMeanwhile extends Error {
  constructor() {
    super('The list of videos changed meanwhile')
    this.name = 'VideosChangedMeanwhile'
  }
}

/** What a file of a video is, as the open route needs it. */
export interface VideoFile {
  readonly contentType: string
  /** The size of a video, which is told by ranges; none for a poster or subtitles, which are small and sent whole. */
  readonly bytes: number | null
  open(range?: ByteRange): Promise<Readable | null>
}

/** The first bytes of a file, with the type they must belong to. */
function startsAs(type: string, head: Buffer): boolean {
  switch (type) {
    case INTRO_VIDEO_TYPE.Mp4:
      return head.length >= HEAD_BYTES && head.toString('latin1', 4, 8) === 'ftyp'
    case INTRO_VIDEO_TYPE.Webm:
      return head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3
    case 'image/jpeg':
      return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff
    case 'text/vtt': {
      const text = head.subarray(head.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])) ? 3 : 0).toString('utf8')
      return text.startsWith('WEBVTT')
    }
    default:
      return false
  }
}

const heldKeys = (video: IntroVideo): string[] => [video.video, video.poster, ...Object.values(video.subtitles)]

/** What the landing page needs of the intro videos: the videos that a place shows and what each language shows on each device. */
export interface PublicIntro {
  readonly introVideos: PublicIntroVideo[]
  readonly introPlaces: PublicIntroPlaces[]
}

/** The places that were kept beside the list, or none where there are none or they no longer parse (the list's own `languages` then stand, with the players that its videos had). */
function keptPlacesOf(records: readonly SiteDocumentRecord[], logger: Logger): IntroLanguagePlaces[] | null {
  const record = records.find(({ key }) => key === SITE_DOCUMENT.IntroVideoPlaces)
  if (record === undefined) return null
  const found = introVideoPlacesDocumentSchema.safeParse(record.document)
  if (found.success) return found.data.places
  logger.warn(
    { key: record.key },
    'The places of the intro videos no longer parse: the shared videos are shown with the players that were kept with them'
  )
  return null
}

/**
 * The videos that some place shows, as the landing page needs them; a document that no longer parses shows none. A video kept before its shape was has
 * none here: `VideoShapes` tells it from the poster. A list that was kept before the places were shows what it showed: each language's video on both
 * devices, with the two players that the video had.
 */
export function publicIntroVideosOf(records: readonly SiteDocumentRecord[], logger: Logger): PublicIntro {
  const record = records.find(({ key }) => key === SITE_DOCUMENT.IntroVideos)
  if (record === undefined) return { introVideos: [], introPlaces: [] }
  const found = introVideosDocumentSchema.safeParse(record.document)
  if (!found.success) {
    logger.warn({ key: record.key }, 'The intro videos no longer parse: the landing page shows its picture')
    return { introVideos: [], introPlaces: [] }
  }
  return publicIntroOf(found.data.videos, placesOf(found.data.videos, keptPlacesOf(records, logger)))
}

interface State {
  readonly videos: IntroVideo[]
  /** The places of every language as they are now (see `placesOf`). */
  readonly places: IntroLanguagePlaces[]
  /** The revision that the document holds, or none while there is no document. */
  readonly revision: number | null
  /** A document that is there and no longer parses: a save replaces it as it is, the only one that can. */
  readonly broken: boolean
  readonly record: SiteDocumentRecord | undefined
}

/**
 * The intro videos of the landing page (I-166): the list is one document of the site's documents, whose revision rises with each save, so that two
 * admins who save at once do not lose each other's video. The bytes of the files pass through as streams and are never held whole.
 */
export class IntroVideos {
  private readonly shapes: VideoShapes

  constructor(
    private readonly documents: SiteDocuments,
    private readonly files: FileStorage,
    private readonly clock: Clock,
    private readonly logger: Logger,
    private readonly newId: () => string = randomUUID
  ) {
    this.shapes = new VideoShapes(files, logger)
  }

  /** Everything as the editor starts from. */
  async list(): Promise<AdminIntroVideos> {
    return this.answer(await this.state())
  }

  /**
   * Keeps a file of a video. The size is declared and counted while the bytes arrive, the first bytes must be those of the type, and a file that
   * does not come whole, or is refused, leaves nothing in the storage.
   */
  async upload(
    kind: SiteVideoFileKind,
    source: AsyncIterable<Uint8Array>,
    length: number | null,
    contentType: string | undefined,
    /** Ends the upload when it is aborted, whatever the storage is doing: the longest the upload may take. */
    signal?: AbortSignal
  ): Promise<SiteVideoFile> {
    if (!this.files.keeps) throw new FileStorageUnavailable('no storage is configured')
    const spec = SITE_VIDEO_FILE_SPEC[kind]
    const type = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
    const ending = spec.types[type]
    if (ending === undefined) throw new UploadRefused('its type is not one of this kind of file')
    if (length === null) throw new UploadLengthRequired()
    if (length > spec.longest) throw new UploadTooLarge(spec.longest)
    if (length < 1) throw new UploadRefused('it is empty')

    const iterator = source[Symbol.asyncIterator]()
    const head: Buffer[] = []
    let headBytes = 0
    let finished = false
    try {
      while (headBytes < HEAD_BYTES) {
        const next = await iterator.next()
        if (next.done === true) {
          finished = true
          break
        }
        head.push(Buffer.from(next.value))
        headBytes += next.value.length
      }
    } catch {
      throw new UploadCut()
    }
    const first = Buffer.concat(head)
    if (!startsAs(type, first)) throw new UploadRefused('its first bytes are not those of its type')

    const declared = length
    let counted = first.length
    const failed: { error: Error | null } = { error: null }
    async function* body(): AsyncGenerator<Uint8Array> {
      try {
        yield first
        while (!finished) {
          const next = await iterator.next()
          if (next.done === true) break
          counted += next.value.length
          if (counted > declared) throw new UploadTooLarge(spec.longest)
          yield next.value
        }
        if (counted !== declared) throw new UploadCut()
      } catch (error) {
        failed.error = error instanceof UploadTooLarge || error instanceof UploadCut ? error : new UploadCut()
        throw failed.error
      }
    }
    const key = siteVideoKeyOf(`${this.newId()}.${ending}`)
    try {
      await this.files.putStream(key, Readable.from(body(), { objectMode: false }), length, type, signal)
    } catch (error) {
      await this.files.delete(key).catch(() => undefined)
      // What the client did is its own failure; anything else is the storage's
      throw failed.error ?? error
    }
    return { key, bytes: length }
  }

  /** Deletes an uploaded file that no video names: the one an admin gave up leaves behind. */
  async discard(name: string): Promise<void> {
    if (!SITE_VIDEO_FILE_NAME.test(name)) throw new VideoNotFound()
    const key = siteVideoKeyOf(name)
    if ((await this.state()).videos.some((video) => heldKeys(video).includes(key))) throw new VideoFileInUse(key)
    await this.files.delete(key)
  }

  /** Adds a video of the files that the uploads kept; it has no language, so the website is as it was until a language is given it. */
  async create(draft: IntroVideoDraft, adminId: string): Promise<AdminIntroVideos> {
    const { type, bytes } = await this.verified(draft)
    const id = this.newId()
    const state = await this.mutate(adminId, (list) => {
      if (list.videos.length >= LONGEST_INTRO_VIDEOS) throw new TooManyVideos()
      this.checkNotHeldElsewhere(list.videos, draft, null)
      return {
        ...list,
        videos: [...list.videos, { ...draft, id, type, bytes, languages: [], computerPlayer: null, phonePlayer: null }]
      }
    })
    return this.answer(state.after)
  }

  /** Replaces a video's name, files and subtitles; the languages that show it are the places' to change, and a file that no video names any more is deleted. */
  async save(id: string, input: IntroVideoDraft, adminId: string, revision: number): Promise<AdminIntroVideos> {
    // A page that is behind is told so before anything else: its files may be the ones that the newer save threw away
    if ((await this.state()).revision !== revision) throw new VideosChangedMeanwhile()
    const { type, bytes } = await this.verified(input)
    const state = await this.mutate(
      adminId,
      (list) => {
        if (!list.videos.some((video) => video.id === id)) throw new VideoNotFound()
        this.checkNotHeldElsewhere(list.videos, input, id)
        return {
          ...list,
          videos: list.videos.map((video) => (video.id === id ? { ...video, ...input, type, bytes } : video))
        }
      },
      revision
    )
    await this.deleteUnused(state.before, state.after.videos)
    return this.answer(state.after)
  }

  /**
   * Sets what a language shows (I-235): its shared video, which both devices show, another video for either, and the player of each device. A language
   * that is given a shared video leaves the one that had it, and a video that is no longer shown anywhere stays in the list.
   */
  async savePlaces(
    language: SiteLanguage,
    input: Omit<SaveIntroPlaces, 'revision'>,
    adminId: string,
    revision: number
  ): Promise<AdminIntroVideos> {
    const wanted = [input.shared, input.computer.video, input.phone.video]
    const state = await this.mutate(
      adminId,
      (list) => {
        for (const id of wanted)
          if (id !== null && !list.videos.some((video) => video.id === id)) throw new VideoNotFound()
        // A device whose own video is the shared one shows it as it does with none
        const own = (id: string | null): string | null => (id === input.shared ? null : id)
        return {
          videos: list.videos.map((video) => ({
            ...video,
            languages: [
              ...video.languages.filter((each) => each !== language),
              ...(video.id === input.shared ? [language] : [])
            ]
          })),
          places: list.places.map((places) =>
            places.language === language
              ? {
                  language,
                  computer: { video: own(input.computer.video), player: input.computer.player },
                  phone: { video: own(input.phone.video), player: input.phone.player }
                }
              : places
          )
        }
      },
      revision
    )
    return this.answer(state.after)
  }

  /** Deletes a video: it leaves the website at once, a language that shared it shows the picture, a device that had it as its own shows the shared video, and its files are deleted from the storage. */
  async remove(id: string, adminId: string): Promise<AdminIntroVideos> {
    const state = await this.mutate(adminId, (list) => {
      if (!list.videos.some((video) => video.id === id)) throw new VideoNotFound()
      return { ...list, videos: list.videos.filter((video) => video.id !== id) }
    })
    await this.deleteUnused(state.before, state.after.videos)
    return this.answer(state.after)
  }

  /** A file of a video of the list, or nothing for a name that none of them names: only what the list holds is served. */
  async file(name: string): Promise<VideoFile | null> {
    if (!SITE_VIDEO_FILE_NAME.test(name)) return null
    const key = siteVideoKeyOf(name)
    const holder = (await this.state()).videos.find((video) => heldKeys(video).includes(key))
    const contentType = siteVideoContentTypeOf(name)
    if (holder === undefined || contentType === null) return null
    return {
      contentType,
      bytes: key === holder.video ? holder.bytes : null,
      open: (range) => this.files.read(key, range)
    }
  }

  /** The type and the size of the video's file, as the storage has it, after every file of the draft is found there. */
  private async verified(draft: IntroVideoDraft): Promise<{ type: IntroVideo['type']; bytes: number }> {
    const keys = [draft.video, draft.poster, ...Object.values(draft.subtitles)]
    const sizes = await Promise.all(keys.map(async (key) => ({ key, size: await this.files.size(key) })))
    for (const { key, size } of sizes) if (size === null) throw new VideoFileMissing(key)
    const type = draft.video.endsWith('.webm') ? INTRO_VIDEO_TYPE.Webm : INTRO_VIDEO_TYPE.Mp4
    return { type, bytes: sizes[0]?.size as number }
  }

  private checkNotHeldElsewhere(videos: readonly IntroVideo[], draft: IntroVideoDraft, own: string | null): void {
    const taken = new Set(videos.filter(({ id }) => id !== own).flatMap(heldKeys))
    for (const key of [draft.video, draft.poster, ...Object.values(draft.subtitles)]) {
      if (taken.has(key)) throw new VideoFileInUse(key)
    }
  }

  private async deleteUnused(before: readonly IntroVideo[], after: readonly IntroVideo[]): Promise<void> {
    const kept = new Set(after.flatMap(heldKeys))
    await Promise.all(
      before
        .flatMap(heldKeys)
        .filter((key) => !kept.has(key))
        .map((key) =>
          this.files.delete(key).catch((error: unknown) => {
            this.logger.warn({ error: String(error) }, 'A file of an intro video that left the list was not deleted')
          })
        )
    )
  }

  /**
   * Applies a change to the list and the places over the revision that was read, and again over a newer one while another admin's save came first. Both
   * documents are written in one transaction, guarded by the list's revision: the list keeps the shared videos and the players of the version before, so
   * that it still reads them, and the places keep the rest.
   */
  private async mutate(
    adminId: string,
    edit: (list: Pick<State, 'videos' | 'places'>) => Pick<State, 'videos' | 'places'>,
    /** The revision that the admin's page was made from: a list that has moved on is not saved over, whoever moved it. */
    expected?: number
  ): Promise<{ before: IntroVideo[]; after: State }> {
    for (let attempt = 0; attempt < SAVE_TRIES; attempt++) {
      const state = await this.state()
      if (expected !== undefined && state.revision !== expected) throw new VideosChangedMeanwhile()
      const edited = edit(state)
      // What the edit left dangling (a video that is gone) is read as none, and the list's players follow the places
      const places = placesOf(edited.videos, edited.places)
      const videos = withLegacyPlayers(edited.videos, places)
      const revision = (state.revision ?? -1) + 1
      const changedAt = this.clock.now()
      const record: SiteDocumentRecord = {
        key: SITE_DOCUMENT.IntroVideos,
        document: { revision, videos },
        changedAt,
        changedBy: adminId
      }
      const kept: SiteDocumentRecord = {
        key: SITE_DOCUMENT.IntroVideoPlaces,
        document: { places },
        changedAt,
        changedBy: adminId
      }
      if (state.broken) {
        await this.documents.save(record)
        await this.documents.save(kept)
      } else if (!(await this.documents.saveIfRevision(record, state.revision, kept))) continue
      return { before: state.videos, after: { videos, places, revision, broken: false, record } }
    }
    throw new VideosChangedMeanwhile()
  }

  private async state(): Promise<State> {
    const records = await this.documents.all()
    const record = records.find(({ key }) => key === SITE_DOCUMENT.IntroVideos)
    if (record === undefined) return { videos: [], places: placesOf([], null), revision: null, broken: false, record }
    const found = introVideosDocumentSchema.safeParse(record.document)
    if (!found.success) {
      this.logger.warn({ key: record.key }, 'The intro videos no longer parse: they are shown and served as none')
      return { videos: [], places: placesOf([], null), revision: null, broken: true, record }
    }
    const { videos, revision } = found.data
    return { videos, places: placesOf(videos, keptPlacesOf(records, this.logger)), revision, broken: false, record }
  }

  private async answer({
    videos,
    places,
    record,
    revision
  }: Pick<State, 'videos' | 'places' | 'record' | 'revision'>): Promise<AdminIntroVideos> {
    return {
      keeps: this.files.keeps,
      revision,
      change: await this.changeOf(record),
      videos: await this.shapes.fill(videos),
      places
    }
  }

  private async changeOf(record: SiteDocumentRecord | undefined): Promise<SiteChange | null> {
    if (record === undefined) return null
    const by = record.changedBy
    const emails =
      by === null
        ? new Map<string, string | null>()
        : await this.documents.emailsOf([by]).catch(() => new Map<string, string | null>())
    return {
      changedAt: record.changedAt.toISOString(),
      changedBy: by === null ? null : { id: by, email: emails.get(by) ?? null }
    }
  }
}
