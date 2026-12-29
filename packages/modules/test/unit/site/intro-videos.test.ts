import { Readable } from 'node:stream'
import {
  SITE_LANGUAGES,
  SITE_VIDEO_FILE_KIND,
  siteVideoKeyOf,
  type IntroPlace,
  type IntroVideoDraft,
  type SiteLanguage
} from '@quaerentor/contracts'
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

  /** The transaction: nothing of the second record is kept unless the first is. */
  async saveIfRevision(
    record: SiteDocumentRecord,
    revision: number | null,
    alongside?: SiteDocumentRecord
  ): Promise<boolean> {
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
    if (alongside !== undefined) await this.save(alongside)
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
    poster: await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg'),
    subtitles: Object.fromEntries(
      await Promise.all(
        withSubtitles.map(async (language) => [language, await upload(SITE_VIDEO_FILE_KIND.Subtitles, VTT, 'text/vtt')])
      )
    ) as IntroVideoDraft['subtitles']
  })

  const revisionOf = async (): Promise<number> => (await videos.list()).revision as number

  const NO_PLACE: IntroPlace = { video: null, player: null }

  /** Gives a language its shared video, and what it shows on each device. */
  const shows = (
    language: SiteLanguage,
    shared: string | null,
    computer: IntroPlace = NO_PLACE,
    phone: IntroPlace = NO_PLACE
  ): Promise<Awaited<ReturnType<IntroVideos['savePlaces']>>> =>
    revisionOf().then((revision) => videos.savePlaces(language, { shared, computer, phone }, ADMIN, revision))

  const added = async (name: string, languages: ('uk' | 'en' | 'ru')[] = []): Promise<string> => {
    const draft = await draftOf(name)
    const list = await videos.create(draft, ADMIN)
    const id = list.videos.at(-1)?.id as string
    for (const language of languages) await shows(language, id)
    return id
  }

  const publicOf = (): ReturnType<typeof publicIntroVideosOf> => publicIntroVideosOf(documents.records, logger())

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
      expect(await videos.list()).toEqual({
        keeps: true,
        revision: null,
        change: null,
        videos: [],
        places: SITE_LANGUAGES.map((language) => ({ language, computer: NO_PLACE, phone: NO_PLACE }))
      })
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
          languages: [],
          computerPlayer: null,
          phonePlayer: null
        }
      ])
      expect(list.change).toEqual({ changedAt: AT.toISOString(), changedBy: { id: ADMIN, email: 'admin@example.com' } })
      expect(publicOf()).toEqual({ introVideos: [], introPlaces: [] })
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
        await shows('uk', list.videos[0]?.id as string)

        expect((await videos.list()).videos[0]?.shape).toEqual({ width: 1080, height: 1920 })
        expect(publicOf().introVideos[0]?.shape).toEqual({ width: 1080, height: 1920 })
      })

      it('is told from the poster for a video that was kept without one, and the stored document is left as it was', async () => {
        const poster = await upload(SITE_VIDEO_FILE_KIND.Poster, jpegOf(1080, 1920), 'image/jpeg')
        await keep(stored(poster))
        const before = JSON.stringify(documents.records)

        expect((await videos.list()).videos[0]?.shape).toEqual({ width: 1080, height: 1920 })
        const shapes = new VideoShapes(files, logger())
        expect((await shapes.fill(publicOf().introVideos))[0]?.shape).toEqual({
          width: 1080,
          height: 1920
        })
        expect(JSON.stringify(documents.records)).toBe(before)
      })

      it('is none where the poster tells nothing, and the figure is wide then', async () => {
        await keep(stored(await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg')))

        expect((await videos.list()).videos[0]?.shape).toBeNull()
        expect(publicOf().introVideos[0]?.shape).toBeNull()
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

    describe('what each language shows (I-235)', () => {
      const stored = (id: string, poster: string, changes: object = {}): object => ({
        id,
        name: 'Kept before',
        video: siteVideoKeyOf(`${id}.mp4`),
        seconds: 20,
        shape: { width: 1080, height: 1920 },
        poster,
        subtitles: {},
        languages: ['uk'],
        type: 'video/mp4',
        bytes: MP4.length,
        ...changes
      })
      const keep = (document: object, key: string = SITE_DOCUMENT.IntroVideos): Promise<void> =>
        documents.save({ key, document, changedAt: AT, changedBy: ADMIN })
      const placesOf = async (language: SiteLanguage): Promise<object | undefined> =>
        (await videos.list()).places.find((each) => each.language === language)

      it('is the shared video on both devices, with no player chosen: the page shows it as it works it out', async () => {
        const first = await added('First', ['uk'])

        expect(await placesOf('uk')).toEqual({ language: 'uk', computer: NO_PLACE, phone: NO_PLACE })
        expect((await videos.list()).videos[0]?.languages).toEqual(['uk'])
        expect(publicOf()).toMatchObject({
          introVideos: [{ id: first }],
          introPlaces: [
            { language: 'uk', computer: { video: first, player: null }, phone: { video: first, player: null } }
          ]
        })
      })

      it('is another video for a phone alone, or for a computer alone, each with a player of its own, the shared one on the other', async () => {
        const first = await added('First', [])
        const second = await added('Second')
        const third = await added('Third')

        await shows('uk', first, { video: null, player: 'tall' }, { video: second, player: 'square' })
        await shows('en', first, { video: third, player: null }, { video: null, player: 'wide' })

        expect(publicOf().introPlaces).toEqual([
          { language: 'uk', computer: { video: first, player: 'tall' }, phone: { video: second, player: 'square' } },
          { language: 'en', computer: { video: third, player: null }, phone: { video: first, player: 'wide' } }
        ])
        expect(publicOf().introVideos.map(({ id }) => id)).toEqual([first, second, third])
        expect(await placesOf('uk')).toEqual({
          language: 'uk',
          computer: { video: null, player: 'tall' },
          phone: { video: second, player: 'square' }
        })
      })

      it('shares one video among many languages and devices, and shows each video once in the words', async () => {
        const first = await added('First', ['uk', 'en', 'ru'])
        const second = await added('Second')
        await shows('ru', first, NO_PLACE, { video: second, player: null })

        expect(publicOf().introVideos.map(({ id }) => id)).toEqual([first, second])
        expect(publicOf().introPlaces.map(({ language }) => language)).toEqual(['uk', 'en', 'ru'])
      })

      it('goes back to the shared video where a device is given none, or the shared one itself', async () => {
        const first = await added('First', ['uk'])
        const second = await added('Second')
        await shows('uk', first, NO_PLACE, { video: second, player: null })

        await shows('uk', first, { video: first, player: null }, NO_PLACE)

        expect(await placesOf('uk')).toEqual({ language: 'uk', computer: NO_PLACE, phone: NO_PLACE })
        expect(publicOf().introVideos.map(({ id }) => id)).toEqual([first])
      })

      it('is the picture for a language with no shared video, which has no video of its own for a device, and keeps the players chosen', async () => {
        const first = await added('First', ['uk'])
        const second = await added('Second')

        await shows('uk', null, { video: second, player: 'tall' }, NO_PLACE)

        expect(publicOf()).toEqual({ introVideos: [], introPlaces: [] })
        expect(await placesOf('uk')).toEqual({
          language: 'uk',
          computer: { video: null, player: 'tall' },
          phone: NO_PLACE
        })
        expect((await videos.list()).videos.find(({ id }) => id === first)?.languages).toEqual([])
      })

      it('refuses a video that is not in the list, whether the shared one or one for a device', async () => {
        const first = await added('First')
        const gone = '00000000-0000-4000-8000-0000000000ff'

        await expect(shows('uk', gone)).rejects.toThrow(VideoNotFound)
        await expect(shows('uk', first, { video: gone, player: null })).rejects.toThrow(VideoNotFound)
        await expect(shows('uk', first, NO_PLACE, { video: gone, player: null })).rejects.toThrow(VideoNotFound)
      })

      it('has a language share one video at most: giving it another takes it from the first', async () => {
        const first = await added('First', ['uk', 'en'])
        const second = await added('Second')

        const list = await shows('en', second)

        expect(list.videos.map(({ id, languages }) => [id, languages])).toEqual([
          [first, ['uk']],
          [second, ['en']]
        ])
      })

      it('stays when a video is saved again: its name and files change, and the languages and places do not', async () => {
        const first = await added('First', ['uk'])
        const second = await added('Second')
        await shows('uk', first, { video: null, player: 'tall' }, { video: second, player: 'square' })
        const kept = (await videos.list()).videos[0] as IntroVideoDraft

        await videos.save(first, { ...kept, name: 'Renamed' }, ADMIN, await revisionOf())

        expect((await videos.list()).videos[0]).toMatchObject({ name: 'Renamed', languages: ['uk'] })
        expect(await placesOf('uk')).toEqual({
          language: 'uk',
          computer: { video: null, player: 'tall' },
          phone: { video: second, player: 'square' }
        })
      })

      it('keeps the players of the version before in the list, the ones of the first shared language, so that going back shows what the page shows', async () => {
        const first = await added('First', [])
        await shows('en', first, { video: null, player: 'square' }, { video: null, player: 'tall' })
        await shows('uk', first, { video: null, player: 'wide' }, NO_PLACE)

        const kept = (await videos.list()).videos[0]
        const document = documents.records.find(({ key }) => key === SITE_DOCUMENT.IntroVideos)?.document

        // `uk` comes before `en`: a language with no choice shows none
        expect(kept).toMatchObject({ languages: ['en', 'uk'], computerPlayer: 'wide', phonePlayer: null })
        expect(document).toMatchObject({ videos: [{ computerPlayer: 'wide', phonePlayer: null }] })
      })

      it('keeps the places in a document of their own, beside the list, in the same save, which the list never names', async () => {
        const first = await added('First', ['uk'])
        const second = await added('Second')
        await shows('uk', first, NO_PLACE, { video: second, player: 'tall' })

        const kept = documents.records.find(({ key }) => key === SITE_DOCUMENT.IntroVideoPlaces)

        expect(Object.keys(kept?.document as object)).toEqual(['places'])
        expect(kept?.document).toMatchObject({
          places: expect.arrayContaining([
            { language: 'uk', computer: NO_PLACE, phone: { video: second, player: 'tall' } }
          ]) as unknown[]
        })
        expect(
          Object.keys(documents.records.find(({ key }) => key === SITE_DOCUMENT.IntroVideos)?.document as object)
        ).toEqual(['revision', 'videos'])
        expect(kept?.changedBy).toBe(ADMIN)
      })

      it('goes back to the shared video of a device whose own video is deleted, and the language whose shared video is deleted shows the picture', async () => {
        const first = await added('First', ['uk', 'en'])
        const second = await added('Second')
        await shows('uk', first, NO_PLACE, { video: second, player: 'square' })
        await shows('en', first, { video: second, player: null }, NO_PLACE)

        const own = await videos.remove(second, ADMIN)

        expect(own.places.find(({ language }) => language === 'uk')).toMatchObject({
          phone: { video: null, player: 'square' }
        })
        expect(
          publicOf().introPlaces.map(({ language, computer, phone }) => [language, computer.video, phone.video])
        ).toEqual([
          ['uk', first, first],
          ['en', first, first]
        ])

        const shared = await videos.remove(first, ADMIN)

        expect(shared.places.find(({ language }) => language === 'uk')).toMatchObject({ phone: { player: 'square' } })
        expect(publicOf()).toEqual({ introVideos: [], introPlaces: [] })
      })

      it('moves what was stored before it by itself: each language shows its video on both devices, with the two players that the video had', async () => {
        const poster = await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg')
        const idA = '00000000-0000-4000-8000-0000000000d1'
        const idB = '00000000-0000-4000-8000-0000000000d2'
        await keep({
          revision: 4,
          videos: [
            stored(idA, poster, { languages: ['uk', 'en'], computerPlayer: 'tall', phonePlayer: 'square' }),
            stored(idB, poster, {
              languages: ['ru'],
              computerPlayer: null,
              phonePlayer: null,
              video: siteVideoKeyOf(`${idB}.webm`),
              type: 'video/webm'
            })
          ]
        })
        const before = JSON.stringify(documents.records)

        expect(publicOf().introPlaces).toEqual([
          { language: 'uk', computer: { video: idA, player: 'tall' }, phone: { video: idA, player: 'square' } },
          { language: 'en', computer: { video: idA, player: 'tall' }, phone: { video: idA, player: 'square' } },
          { language: 'ru', computer: { video: idB, player: null }, phone: { video: idB, player: null } }
        ])
        expect(
          (await videos.list()).places.slice(0, 3).map(({ computer, phone }) => [computer.player, phone.player])
        ).toEqual([
          ['tall', 'square'],
          ['tall', 'square'],
          [null, null]
        ])
        expect(JSON.stringify(documents.records)).toBe(before)

        // The first save of anything writes the places down, and they stay the same
        await videos.create(await draftOf('Next'), ADMIN)

        expect(documents.records.some(({ key }) => key === SITE_DOCUMENT.IntroVideoPlaces)).toBe(true)
        expect(
          publicOf().introPlaces.map(({ language, computer, phone }) => [language, computer.player, phone.player])
        ).toEqual([
          ['uk', 'tall', 'square'],
          ['en', 'tall', 'square'],
          ['ru', null, null]
        ])
      })

      it('reads a list that has a video with no shape and no player as it was read before, and the document is left as it was', async () => {
        const poster = await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg')
        const bare = { ...stored('00000000-0000-4000-8000-0000000000d3', poster), shape: undefined }
        await keep({ revision: 0, videos: [bare] })
        const before = JSON.stringify(documents.records)

        expect(publicOf()).toMatchObject({
          introVideos: [{ shape: null }],
          introPlaces: [{ language: 'uk', computer: { player: null }, phone: { player: null } }]
        })
        expect((await videos.list()).videos[0]).toMatchObject({ computerPlayer: null, phonePlayer: null })
        expect(JSON.stringify(documents.records)).toBe(before)
      })

      it('reads a video of its own that is gone, or is the shared one, or belongs to a language with no shared video, as the shared one', async () => {
        const poster = await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg')
        const idA = '00000000-0000-4000-8000-0000000000d4'
        await keep({ revision: 0, videos: [stored(idA, poster)] })
        const gone = '00000000-0000-4000-8000-0000000000ee'
        await keep(
          {
            places: [
              { language: 'uk', computer: { video: gone, player: 'tall' }, phone: { video: idA, player: null } },
              { language: 'en', computer: { video: idA, player: null }, phone: NO_PLACE }
            ]
          },
          SITE_DOCUMENT.IntroVideoPlaces
        )

        expect(publicOf().introPlaces).toEqual([
          { language: 'uk', computer: { video: idA, player: 'tall' }, phone: { video: idA, player: null } }
        ])
        expect((await videos.list()).places.find(({ language }) => language === 'en')).toEqual({
          language: 'en',
          computer: NO_PLACE,
          phone: NO_PLACE
        })
      })

      it('reads the shared videos with the players that were kept with them, and warns, when the places no longer parse', async () => {
        const poster = await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg')
        await keep({
          revision: 0,
          videos: [stored('00000000-0000-4000-8000-0000000000d5', poster, { phonePlayer: 'tall' })]
        })
        await keep({ places: 'broken' }, SITE_DOCUMENT.IntroVideoPlaces)

        expect(publicOf().introPlaces[0]).toMatchObject({ language: 'uk', phone: { player: 'tall' } })
        expect(warnings).toContain(
          'The places of the intro videos no longer parse: the shared videos are shown with the players that were kept with them'
        )
      })

      it('refuses a save over a list that has moved on, and keeps the places that the other admin saved', async () => {
        const first = await added('First', ['uk'])
        const seen = await revisionOf()
        await videos.savePlaces(
          'uk',
          { shared: first, computer: { video: null, player: 'tall' }, phone: NO_PLACE },
          ADMIN,
          seen
        )

        await expect(
          videos.savePlaces(
            'uk',
            { shared: first, computer: { video: null, player: 'square' }, phone: NO_PLACE },
            ADMIN,
            seen
          )
        ).rejects.toThrow(VideosChangedMeanwhile)

        expect(await placesOf('uk')).toMatchObject({ computer: { player: 'tall' } })
      })

      it('writes nothing of the places when the list was saved by another admin between the read and the write, and keeps what that admin saved', async () => {
        const first = await added('First', ['uk'])
        const seen = await revisionOf()
        documents.beforeCheck = async () => {
          await videos.create(await draftOf('Theirs'), ADMIN)
        }

        await expect(
          videos.savePlaces('en', { shared: first, computer: NO_PLACE, phone: NO_PLACE }, ADMIN, seen)
        ).rejects.toThrow(VideosChangedMeanwhile)

        expect((await videos.list()).videos.map(({ name, languages }) => [name, languages])).toEqual([
          ['First', ['uk']],
          ['Theirs', []]
        ])
        expect(publicOf().introPlaces.map(({ language }) => language)).toEqual(['uk'])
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

    it('keeps 24 videos and no more', async () => {
      for (let each = 0; each < 24; each++) await added(`Video ${String(each)}`)

      await expect(videos.create(await draftOf('One too many'), ADMIN)).rejects.toThrow(TooManyVideos)
    })

    it('deletes the files that a replaced video no longer names, and keeps the others', async () => {
      const id = await added('Intro', ['uk'])
      const before = (await videos.list()).videos[0] as IntroVideoDraft & { id: string }
      const poster = await upload(SITE_VIDEO_FILE_KIND.Poster, JPEG, 'image/jpeg')

      await videos.save(id, { ...before, poster }, ADMIN, await revisionOf())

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
      await videos.save(id, { ...kept, poster }, ADMIN, seen)

      await expect(videos.save(id, { ...kept, name: 'Late' }, ADMIN, seen)).rejects.toThrow(VideosChangedMeanwhile)

      expect((await videos.list()).videos[0]?.name).toBe('Intro')
    })

    it('deletes a video, which leaves the website at once, and its files go from the storage', async () => {
      const id = await added('Intro', ['uk'])
      const kept = (await videos.list()).videos[0]

      const list = await videos.remove(id, ADMIN)

      expect(list.videos).toEqual([])
      expect(publicOf()).toEqual({ introVideos: [], introPlaces: [] })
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
      expect(publicOf()).toEqual({ introVideos: [], introPlaces: [] })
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
