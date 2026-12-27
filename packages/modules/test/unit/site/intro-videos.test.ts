import { Readable } from 'node:stream'
import { SITE_VIDEO_FILE_KIND, siteVideoKeyOf, type IntroVideoDraft } from '@quaerentor/contracts'
import { jpegOf } from '../../support/site/jpeg.js'
import type { Logger } from '@quaerentor/kernel'
import { FileStorageUnavailable } from '../../../src/accounts/index.js'
import {
  IntroVideos,
  publicIntroVideosOf,
  TooManyVideos,
  UploadCut,
  UploadLengthRequired,
  UploadRefused,
  UploadTooLarge,
  VideoFileInUse,
  VideoFileMissing,
  VideoNotFound,
  VideosChangedMeanwhile
} from '../../../src/site/application/intro-videos.js'
import {
  SITE_DOCUMENT,
  type SiteDocumentRecord,
  type SiteDocuments
} from '../../../src/site/application/site-documents.js'
import { VideoShapes } from '../../../src/site/application/video-shapes.js'
import { MemoryFiles } from '../../support/accounts/memory-files.js'

const AT = new Date('2026-12-26T12:00:00Z')
const ADMIN = '00000000-0000-4000-8000-0000000000aa'

/** The documents in memory, which a save refuses when its revision is not the one that is kept, as the store does. */
class MemoryDocuments implements SiteDocuments {
  records: SiteDocumentRecord[] = []
  /** Runs before the next check of a revision, to let another admin's save come first. */
  beforeCheck: (() => Promise<void>) | null = null
  /** Another admin saves before every check of a revision: the revision that is kept rises each time. */
  interfering = false

  all(): Promise<SiteDocumentRecord[]> {
    return Promise.resolve([...this.records])
  }

  save(record: SiteDocumentRecord): Promise<void> {
    this.records = [...this.records.filter(({ key }) => key !== record.key), record]
    return Promise.resolve()
  }

  async saveIfRevision(record: SiteDocumentRecord, revision: number | null): Promise<boolean> {
    const hook = this.beforeCheck
    this.beforeCheck = null
    await hook?.()
    if (this.interfering) {
      const other = this.records.find(({ key }) => key === record.key)
      if (other !== undefined) {
        const document = other.document as { revision: number }
        this.records = this.records.map((each) =>
          each === other ? { ...each, document: { ...document, revision: document.revision + 1 } } : each
        )
      }
    }
    const found = this.records.find(({ key }) => key === record.key)
    const held = found === undefined ? null : (found.document as { revision: number }).revision
    if (held !== revision) return false
    await this.save(record)
    return true
  }

  emailsOf(ids: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
    return Promise.resolve(new Map(ids.map((id) => [id, 'admin@example.com'])))
  }
}

const chunksOf = async (stream: Readable): Promise<Buffer[]> => {
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array))
  return chunks
}

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(40, 1)])
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(40, 2)])
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
const VTT = Buffer.from('WEBVTT\n\n00:00.000 --> 00:02.000\nHello\n')

/** A body that arrives in pieces of `size` bytes. */
function pieces(bytes: Buffer, size = 7): AsyncIterable<Uint8Array> {
  return Readable.from(
    (function* () {
      for (let at = 0; at < bytes.length; at += size) yield bytes.subarray(at, at + size)
    })(),
    { objectMode: false }
  )
}

describe('the intro videos of the landing page (I-166)', () => {
  let documents: MemoryDocuments
  let files: MemoryFiles
  let videos: IntroVideos
  let warnings: string[]
  let next: number

  const logger = (): Logger => ({
    debug: () => undefined,
    info: () => undefined,
    warn: (_fields, message) => void warnings.push(message),
    error: () => undefined
  })

  const upload = async (
    kind: (typeof SITE_VIDEO_FILE_KIND)[keyof typeof SITE_VIDEO_FILE_KIND],
    bytes: Buffer,
    type: string
  ): Promise<string> => (await videos.upload(kind, pieces(bytes), bytes.length, type)).key

  /** The keys of the three files of a video that was uploaded, with the languages' subtitles. */
  const draftOf = async (name: string, withSubtitles: ('uk' | 'en')[] = []): Promise<IntroVideoDraft> => ({
    name,
    video: await upload(SITE_VIDEO_FILE_KIND.Video, MP4, 'video/mp4'),
    seconds: 30,
    shape: { width: 720, height: 1280 },
    computerPlayer: null,
    phonePlayer: null,
    poster: await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg'),
    subtitles: Object.fromEntries(
      await Promise.all(
        withSubtitles.map(async (language) => [language, await upload(SITE_VIDEO_FILE_KIND.Subtitles, VTT, 'text/vtt')])
      )
    ) as IntroVideoDraft['subtitles']
  })

  const revisionOf = async (): Promise<number> => (await videos.list()).revision as number

  const added = async (name: string, languages: ('uk' | 'en' | 'ru')[] = []): Promise<string> => {
    const draft = await draftOf(name)
    const list = await videos.create(draft, ADMIN)
    const id = list.videos.at(-1)?.id as string
    if (languages.length > 0) await videos.save(id, { ...draft, languages }, ADMIN, await revisionOf())
    return id
  }

  beforeEach(() => {
    documents = new MemoryDocuments()
    files = new MemoryFiles()
    warnings = []
    next = 0
    const id = (): string => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`
    videos = new IntroVideos(documents, files, { now: () => AT }, logger(), id)
  })

  describe('an upload', () => {
    it('keeps the file as it arrives, under a new name, with the type that was sent', async () => {
      const answer = await videos.upload(SITE_VIDEO_FILE_KIND.Video, pieces(MP4), MP4.length, 'video/mp4')

      expect(answer).toEqual({ key: siteVideoKeyOf('00000000-0000-4000-8000-000000000001.mp4'), bytes: MP4.length })
      expect(files.files.get(answer.key)).toEqual({ bytes: MP4, contentType: 'video/mp4' })
      const webm = await videos.upload(SITE_VIDEO_FILE_KIND.Video, pieces(WEBM), WEBM.length, 'video/webm; codecs=vp9')
      expect(webm.key).toMatch(/\.webm$/)
    })

    it('refuses a type that the kind of file may not be, bytes that are not those of the type, and an empty file, and keeps nothing', async () => {
      await expect(videos.upload(SITE_VIDEO_FILE_KIND.Video, pieces(JPEG), JPEG.length, 'image/jpeg')).rejects.toThrow(
        UploadRefused
      )
      await expect(videos.upload(SITE_VIDEO_FILE_KIND.Video, pieces(JPEG), JPEG.length, 'video/mp4')).rejects.toThrow(
        UploadRefused
      )
      await expect(videos.upload(SITE_VIDEO_FILE_KIND.Video, pieces(WEBM), WEBM.length, 'video/mp4')).rejects.toThrow(
        UploadRefused
      )
      await expect(videos.upload(SITE_VIDEO_FILE_KIND.Poster, pieces(MP4), MP4.length, 'image/jpeg')).rejects.toThrow(
        UploadRefused
      )
      await expect(videos.upload(SITE_VIDEO_FILE_KIND.Subtitles, pieces(MP4), MP4.length, 'text/vtt')).rejects.toThrow(
        UploadRefused
      )
      await expect(videos.upload(SITE_VIDEO_FILE_KIND.Video, pieces(Buffer.alloc(0)), 0, 'video/mp4')).rejects.toThrow(
        UploadRefused
      )
      await expect(videos.upload(SITE_VIDEO_FILE_KIND.Video, pieces(MP4), MP4.length, undefined)).rejects.toThrow(
        UploadRefused
      )
      expect(files.files.size).toBe(0)
      expect(files.calls).toEqual([])
    })

    it('accepts subtitles that begin with a byte order mark', async () => {
      const bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), VTT])
      await expect(
        videos.upload(SITE_VIDEO_FILE_KIND.Subtitles, pieces(bom), bom.length, 'text/vtt')
      ).resolves.toBeDefined()
    })

    it('refuses a file that is one byte over what its kind may be, before it reads one, and one that says no length', async () => {
      let reads = 0
      const source = {
        [Symbol.asyncIterator]: () => {
          reads++
          return Readable.from([])[Symbol.asyncIterator]()
        }
      } as AsyncIterable<Uint8Array>

      await expect(
        videos.upload(SITE_VIDEO_FILE_KIND.Video, source, 100 * 1024 * 1024 + 1, 'video/mp4')
      ).rejects.toThrow(UploadTooLarge)
      await expect(videos.upload(SITE_VIDEO_FILE_KIND.Poster, source, 512 * 1024 + 1, 'image/jpeg')).rejects.toThrow(
        UploadTooLarge
      )
      await expect(videos.upload(SITE_VIDEO_FILE_KIND.Video, source, null, 'video/mp4')).rejects.toThrow(
        UploadLengthRequired
      )
      expect(reads).toBe(0)
    })

    it('keeps no file when the connection is cut, whether before the type is known, in the middle, or before the end', async () => {
      async function* cutAfter(bytes: Buffer, at: number): AsyncGenerator<Uint8Array> {
        yield bytes.subarray(0, at)
        await Promise.resolve()
        throw new Error('aborted')
      }

      await expect(
        videos.upload(SITE_VIDEO_FILE_KIND.Video, cutAfter(MP4, 5), MP4.length, 'video/mp4')
      ).rejects.toThrow(UploadCut)
      await expect(
        videos.upload(SITE_VIDEO_FILE_KIND.Video, cutAfter(MP4, 30), MP4.length, 'video/mp4')
      ).rejects.toThrow(UploadCut)
      // The body ends short of the length that it said
      await expect(
        videos.upload(SITE_VIDEO_FILE_KIND.Video, pieces(MP4.subarray(0, 30)), MP4.length, 'video/mp4')
      ).rejects.toThrow(UploadCut)
      // …or goes on past it
      await expect(videos.upload(SITE_VIDEO_FILE_KIND.Video, pieces(MP4), MP4.length - 3, 'video/mp4')).rejects.toThrow(
        UploadTooLarge
      )

      expect(files.files.size).toBe(0)
    })

    it('is the storage’s failure when the storage fails, and when none is kept', async () => {
      files.failing.add('putStream')
      await expect(videos.upload(SITE_VIDEO_FILE_KIND.Video, pieces(MP4), MP4.length, 'video/mp4')).rejects.toThrow(
        FileStorageUnavailable
      )
      expect(files.files.size).toBe(0)
      const none = new IntroVideos(
        documents,
        Object.create(files, { keeps: { value: false } }) as MemoryFiles,
        { now: () => AT },
        logger()
      )
      await expect(none.upload(SITE_VIDEO_FILE_KIND.Video, pieces(MP4), MP4.length, 'video/mp4')).rejects.toThrow(
        FileStorageUnavailable
      )
    })

    it('passes a body that is far larger than the memory it holds, a chunk at a time', async () => {
      const total = 100 * 1024 * 1024
      const chunk = Buffer.alloc(1024 * 1024, 7)
      let peak = 0
      let held = 0
      const sink = {
        keeps: true,
        putStream: async (_key: string, body: Readable): Promise<void> => {
          for await (const part of body) {
            held += (part as Buffer).length
            peak = Math.max(peak, process.memoryUsage().arrayBuffers)
          }
        },
        delete: () => Promise.resolve()
      }
      async function* generated(): AsyncGenerator<Uint8Array> {
        await Promise.resolve()
        yield MP4
        for (let sent = MP4.length; sent < total; sent += chunk.length) {
          yield chunk.subarray(0, Math.min(chunk.length, total - sent))
        }
      }
      const streaming = new IntroVideos(documents, sink as never, { now: () => AT }, logger())
      const before = process.memoryUsage().arrayBuffers

      await streaming.upload(SITE_VIDEO_FILE_KIND.Video, generated(), total, 'video/mp4')

      expect(held).toBe(total)
      // The chunks are made of one buffer that is shared, so what grows is what the stream itself holds back
      expect(peak - before).toBeLessThan(32 * 1024 * 1024)
    })
  })

  describe('the list', () => {
    it('is empty and keeps files while nothing was added', async () => {
      expect(await videos.list()).toEqual({ keeps: true, revision: null, change: null, videos: [] })
    })

    it('adds a video of the files that were uploaded, with no language, and tells who changed it', async () => {
      const draft = await draftOf('Intro', ['uk'])

      const list = await videos.create(draft, ADMIN)

      expect(list.videos).toEqual([
        {
          ...draft,
          id: expect.any(String) as string,
          type: 'video/mp4',
          bytes: MP4.length,
          languages: []
        }
      ])
      expect(list.change).toEqual({ changedAt: AT.toISOString(), changedBy: { id: ADMIN, email: 'admin@example.com' } })
      expect(publicIntroVideosOf(documents.records, logger())).toEqual([])
    })

    describe('the shape of a video (I-229)', () => {
      const STORED_AT = '00000000-0000-4000-8000-0000000000c1'
      const stored = (poster: string, changes: object = {}): object => ({
        id: STORED_AT,
        name: 'Kept before',
        video: siteVideoKeyOf(`${STORED_AT}.mp4`),
        seconds: 20,
        poster,
        subtitles: {},
        languages: ['uk'],
        type: 'video/mp4',
        bytes: MP4.length,
        ...changes
      })
      const keep = async (...videosOfList: object[]): Promise<void> =>
        documents.save({
          key: SITE_DOCUMENT.IntroVideos,
          document: { revision: 0, videos: videosOfList },
          changedAt: AT,
          changedBy: ADMIN
        })

      it('is kept as the admin area read it, told in the list and in the public words', async () => {
        const draft = await draftOf('Vertical')

        const list = await videos.create({ ...draft, shape: { width: 1080, height: 1920 } }, ADMIN)
        await videos.save(
          list.videos[0]?.id as string,
          { ...(list.videos[0] as IntroVideoDraft), languages: ['uk'] },
          ADMIN,
          list.revision as number
        )

        expect((await videos.list()).videos[0]?.shape).toEqual({ width: 1080, height: 1920 })
        expect(publicIntroVideosOf(documents.records, logger())[0]?.shape).toEqual({ width: 1080, height: 1920 })
      })

      it('is told from the poster for a video that was kept without one, and the stored document is left as it was', async () => {
        const poster = await upload(SITE_VIDEO_FILE_KIND.Poster, jpegOf(1080, 1920), 'image/jpeg')
        await keep(stored(poster))
        const before = JSON.stringify(documents.records)

        expect((await videos.list()).videos[0]?.shape).toEqual({ width: 1080, height: 1920 })
        const shapes = new VideoShapes(files, logger())
        expect((await shapes.fill(publicIntroVideosOf(documents.records, logger())))[0]?.shape).toEqual({
          width: 1080,
          height: 1920
        })
        expect(JSON.stringify(documents.records)).toBe(before)
      })

      it('is none where the poster tells nothing, and the figure is wide then', async () => {
        await keep(stored(await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg')))

        expect((await videos.list()).videos[0]?.shape).toBeNull()
        expect(publicIntroVideosOf(documents.records, logger())[0]?.shape).toBeNull()
      })

      it('is none, with a warning, when the storage cannot be asked, and is asked again next time', async () => {
        const poster = await upload(SITE_VIDEO_FILE_KIND.Poster, jpegOf(720, 720), 'image/jpeg')
        await keep(stored(poster))
        files.failing.add('get')

        expect((await videos.list()).videos[0]?.shape).toBeNull()
        expect(warnings).toContain('The shape of an intro video could not be read from its poster')

        files.failing.delete('get')
        expect((await videos.list()).videos[0]?.shape).toEqual({ width: 720, height: 720 })
      })
    })

    describe('the players that an admin chose (I-230)', () => {
      const saveWith = async (
        draft: IntroVideoDraft,
        choice: Pick<IntroVideoDraft, 'computerPlayer' | 'phonePlayer'>,
        languages: ('uk' | 'en')[] = ['uk']
      ): Promise<void> => {
        const list = await videos.create(draft, ADMIN)
        const own = list.videos[0] as IntroVideoDraft & { id: string }
        await videos.save(own.id, { ...own, ...choice, languages }, ADMIN, list.revision as number)
      }

      it('are kept as chosen, for each kind of screen, in the list and in the public words', async () => {
        await saveWith(await draftOf('Chosen'), { computerPlayer: 'tall', phonePlayer: 'square' })

        expect((await videos.list()).videos[0]).toMatchObject({ computerPlayer: 'tall', phonePlayer: 'square' })
        expect(publicIntroVideosOf(documents.records, logger())[0]).toMatchObject({
          computerPlayer: 'tall',
          phonePlayer: 'square'
        })
      })

      it('are none for a video that nobody chose for, and the document keeps none', async () => {
        await saveWith(await draftOf('Not chosen'), { computerPlayer: null, phonePlayer: null })

        expect(publicIntroVideosOf(documents.records, logger())[0]).toMatchObject({
          computerPlayer: null,
          phonePlayer: null
        })
        expect(JSON.stringify(documents.records)).toContain('"computerPlayer":null')
      })

      it('are taken back by a save that sends none, and the other kind of screen keeps its own', async () => {
        const draft = await draftOf('Taken back')
        const list = await videos.create({ ...draft, computerPlayer: 'tall', phonePlayer: 'square' }, ADMIN)
        const own = list.videos[0] as IntroVideoDraft & { id: string }

        await videos.save(own.id, { ...own, phonePlayer: null, languages: ['uk'] }, ADMIN, list.revision as number)

        expect(publicIntroVideosOf(documents.records, logger())[0]).toMatchObject({
          computerPlayer: 'tall',
          phonePlayer: null
        })
      })

      it('stay with the video when its file is replaced by one of another shape, so that the one worked out follows the file', async () => {
        const draft = await draftOf('Replaced')
        const list = await videos.create({ ...draft, shape: { width: 1080, height: 1920 }, phonePlayer: 'wide' }, ADMIN)
        const own = list.videos[0] as IntroVideoDraft & { id: string }
        const next = await draftOf('Replaced')

        await videos.save(
          own.id,
          { ...own, video: next.video, poster: next.poster, shape: { width: 1000, height: 1000 }, languages: ['uk'] },
          ADMIN,
          list.revision as number
        )

        expect(publicIntroVideosOf(documents.records, logger())[0]).toMatchObject({
          shape: { width: 1000, height: 1000 },
          phonePlayer: 'wide',
          computerPlayer: null
        })
      })

      it('are none for a document that was stored before them, with the document left as it was', async () => {
        const poster = await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg')
        const before = {
          id: '00000000-0000-4000-8000-0000000000c2',
          name: 'Kept before',
          video: siteVideoKeyOf('00000000-0000-4000-8000-0000000000c2.mp4'),
          seconds: 20,
          shape: { width: 1080, height: 1080 },
          poster,
          subtitles: {},
          languages: ['uk'],
          type: 'video/mp4',
          bytes: MP4.length
        }
        await documents.save({
          key: SITE_DOCUMENT.IntroVideos,
          document: { revision: 0, videos: [before] },
          changedAt: AT,
          changedBy: ADMIN
        })
        const stored = JSON.stringify(documents.records)

        expect(publicIntroVideosOf(documents.records, logger())[0]).toMatchObject({
          shape: { width: 1080, height: 1080 },
          computerPlayer: null,
          phonePlayer: null
        })
        expect((await videos.list()).videos[0]).toMatchObject({ computerPlayer: null, phonePlayer: null })
        expect(JSON.stringify(documents.records)).toBe(stored)
      })
    })

    it('refuses a video whose file is not in the storage, and one that takes the file of another', async () => {
      const draft = await draftOf('Intro')
      files.files.delete(draft.poster)
      await expect(videos.create(draft, ADMIN)).rejects.toThrow(VideoFileMissing)

      const other = await draftOf('Other')
      await videos.create(other, ADMIN)
      await expect(videos.create({ ...(await draftOf('Third')), video: other.video }, ADMIN)).rejects.toThrow(
        VideoFileInUse
      )
    })

    it('keeps ten videos and no more', async () => {
      for (let each = 0; each < 10; each++) await added(`Video ${String(each)}`)

      await expect(videos.create(await draftOf('One too many'), ADMIN)).rejects.toThrow(TooManyVideos)
    })

    it('has a language show one video at most: ticking it for another video takes it from the first', async () => {
      const first = await added('First', ['uk', 'en'])
      const second = await added('Second')
      const secondDraft = (await videos.list()).videos.find(({ id }) => id === second) as IntroVideoDraft

      const list = await videos.save(second, { ...secondDraft, languages: ['en', 'ru'] }, ADMIN, await revisionOf())

      expect(list.videos.map(({ id, languages }) => [id, languages])).toEqual([
        [first, ['uk']],
        [second, ['en', 'ru']]
      ])
      expect(publicIntroVideosOf(documents.records, logger()).map(({ languages }) => languages)).toEqual([
        ['uk'],
        ['en', 'ru']
      ])
    })

    it('deletes the files that a replaced video no longer names, and keeps the others', async () => {
      const id = await added('Intro', ['uk'])
      const before = (await videos.list()).videos[0] as IntroVideoDraft & { id: string }
      const poster = await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg')

      await videos.save(id, { ...before, poster, languages: ['uk'] }, ADMIN, await revisionOf())

      expect(files.files.has(before.poster)).toBe(false)
      expect(files.files.has(poster)).toBe(true)
      expect(files.files.has(before.video)).toBe(true)
    })

    it('refuses to save a video over a list that has moved on since the page was made, so that a change of another admin to it is not undone', async () => {
      const id = await added('Intro')
      const seen = await revisionOf()
      const kept = (await videos.list()).videos[0] as IntroVideoDraft
      const poster = await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg')
      // Another admin saves the same video first
      await videos.save(id, { ...kept, poster, languages: ['uk'] }, ADMIN, seen)

      await expect(videos.save(id, { ...kept, languages: ['en'] }, ADMIN, seen)).rejects.toThrow(VideosChangedMeanwhile)

      expect((await videos.list()).videos[0]?.languages).toEqual(['uk'])
    })

    it('deletes a video, which leaves the website at once, and its files go from the storage', async () => {
      const id = await added('Intro', ['uk'])
      const kept = (await videos.list()).videos[0]

      const list = await videos.remove(id, ADMIN)

      expect(list.videos).toEqual([])
      expect(publicIntroVideosOf(documents.records, logger())).toEqual([])
      expect(files.files.has(kept?.video as string)).toBe(false)
      expect(files.files.has(kept?.poster as string)).toBe(false)
      await expect(videos.remove(id, ADMIN)).rejects.toThrow(VideoNotFound)
    })

    it('only logs a file that cannot be deleted, since the list is already saved', async () => {
      const id = await added('Intro')
      files.failing.add('delete')

      const list = await videos.remove(id, ADMIN)

      expect(list.videos).toEqual([])
      // Its video and its poster
      expect(warnings).toEqual(Array(2).fill('A file of an intro video that left the list was not deleted'))
    })

    it('does not lose the video of another admin who saved between the read and the save', async () => {
      const draft = await draftOf('Mine')
      const theirs = await draftOf('Theirs')
      documents.beforeCheck = async () => {
        await videos.create(theirs, ADMIN)
      }

      const list = await videos.create(draft, ADMIN)

      expect(list.videos.map(({ name }) => name)).toEqual(['Theirs', 'Mine'])
      expect((documents.records[0]?.document as { revision: number }).revision).toBe(1)
    })

    it('gives up when the list changes at every try', async () => {
      await videos.create(await draftOf('First'), ADMIN)
      documents.interfering = true

      await expect(videos.create(await draftOf('Mine'), ADMIN)).rejects.toThrow(VideosChangedMeanwhile)
    })

    it('shows no video, and logs it, when the document no longer parses; the next save replaces it', async () => {
      documents.records = [{ key: 'intro-videos', document: { videos: 'broken' }, changedAt: AT, changedBy: null }]

      expect((await videos.list()).videos).toEqual([])
      expect(publicIntroVideosOf(documents.records, logger())).toEqual([])
      await videos.create(await draftOf('New'), ADMIN)

      expect((await videos.list()).videos).toHaveLength(1)
    })

    it('discards an uploaded file that no video names, and refuses one that a video names', async () => {
      const draft = await draftOf('Intro')
      await videos.create(draft, ADMIN)
      const stray = await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg')

      await videos.discard(stray.split('/')[1] as string)
      await expect(videos.discard(draft.poster.split('/')[1] as string)).rejects.toThrow(VideoFileInUse)
      await expect(videos.discard('../secret')).rejects.toThrow(VideoNotFound)

      expect(files.files.has(stray)).toBe(false)
      expect(files.files.has(draft.poster)).toBe(true)
    })
  })

  describe('the files that are served', () => {
    it('serves only the files that a video of the list names, a video by ranges and the others whole', async () => {
      const draft = await draftOf('Intro', ['uk'])
      await videos.create(draft, ADMIN)
      const name = (key: string): string => key.split('/')[1] as string

      const video = await videos.file(name(draft.video))
      expect(video).toMatchObject({ contentType: 'video/mp4', bytes: MP4.length })
      const part = await video?.open({ start: 2, end: 5 })
      expect(Buffer.concat(await chunksOf(part as Readable))).toEqual(MP4.subarray(2, 6))
      expect(await videos.file(name(draft.poster))).toMatchObject({ contentType: 'image/jpeg', bytes: null })
      expect(await videos.file(name(draft.subtitles.uk as string))).toMatchObject({
        contentType: 'text/vtt; charset=utf-8',
        bytes: null
      })
      const stray = await upload(SITE_VIDEO_FILE_KIND.Video, MP4, 'video/mp4')
      expect(await videos.file(name(stray))).toBeNull()
      expect(await videos.file('../../etc/passwd')).toBeNull()
      expect(await videos.file('notes.txt')).toBeNull()
    })

    it('serves nothing of a video that was deleted', async () => {
      const draft = await draftOf('Intro')
      const id = (await videos.create(draft, ADMIN)).videos[0]?.id as string
      await videos.remove(id, ADMIN)

      expect(await videos.file(draft.video.split('/')[1] as string)).toBeNull()
    })
  })
})
