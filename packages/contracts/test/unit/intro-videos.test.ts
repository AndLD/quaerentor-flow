import {
  introVideoDraftSchema,
  introVideosDocumentSchema,
  siteVideoContentTypeOf,
  SITE_VIDEO_FILE_NAME,
  siteVideoKeyOf,
  siteVideoPathOf,
  siteWordsSchema
} from '../../src/index.js'

const id = (letter: string): string => `00000000-0000-4000-8000-0000000000${letter}${letter}`
const video = (letter: string, languages: string[]): object => ({
  id: id(letter),
  name: 'Intro',
  video: siteVideoKeyOf(`${id(letter)}.mp4`),
  seconds: 30,
  poster: siteVideoKeyOf(`${id(letter)}.jpg`),
  subtitles: {},
  languages,
  type: 'video/mp4',
  bytes: 1000
})

describe('the intro videos (I-166)', () => {
  it('names the media type of each file by its name, and none for another', () => {
    expect(siteVideoContentTypeOf('a.mp4')).toBe('video/mp4')
    expect(siteVideoContentTypeOf('a.webm')).toBe('video/webm')
    expect(siteVideoContentTypeOf('a.jpg')).toBe('image/jpeg')
    expect(siteVideoContentTypeOf('a.vtt')).toBe('text/vtt; charset=utf-8')
    expect(siteVideoContentTypeOf('a.exe')).toBeNull()
  })

  it('has file names that are an id and one of four endings, and addresses under the API', () => {
    expect(SITE_VIDEO_FILE_NAME.test(`${id('a')}.webm`)).toBe(true)
    expect(SITE_VIDEO_FILE_NAME.test(`${id('a')}.svg`)).toBe(false)
    expect(SITE_VIDEO_FILE_NAME.test(`../${id('a')}.mp4`)).toBe(false)
    expect(siteVideoPathOf(siteVideoKeyOf('a.mp4'))).toBe('/api/files/site-videos/a.mp4')
  })

  it('takes a language for one video at most, and ten videos at most', () => {
    const valid = { revision: 0, videos: [video('a', ['uk']), video('b', ['en'])] }
    expect(introVideosDocumentSchema.safeParse(valid).success).toBe(true)
    expect(
      introVideosDocumentSchema.safeParse({ revision: 0, videos: [video('a', ['uk']), video('b', ['uk'])] }).success
    ).toBe(false)
    const eleven = Array.from({ length: 11 }, (_unused, each) => video(String(each % 10), []))
    expect(introVideosDocumentSchema.safeParse({ revision: 0, videos: eleven }).success).toBe(false)
  })

  it('takes a draft of the files of the uploads and no key of another place', () => {
    const draft = {
      name: ' Intro ',
      video: siteVideoKeyOf(`${id('a')}.webm`),
      seconds: 12,
      poster: siteVideoKeyOf(`${id('b')}.jpg`),
      subtitles: { uk: siteVideoKeyOf(`${id('c')}.vtt`) }
    }
    expect(introVideoDraftSchema.parse(draft).name).toBe('Intro')
    expect(introVideoDraftSchema.safeParse({ ...draft, video: `site/${id('a')}.mp4` }).success).toBe(false)
    expect(introVideoDraftSchema.safeParse({ ...draft, name: 'a\nb' }).success).toBe(false)
    expect(introVideoDraftSchema.safeParse({ ...draft, subtitles: { uk: draft.poster } }).success).toBe(false)
  })

  describe('the shape of a video (I-229)', () => {
    const draft = {
      name: 'Intro',
      video: siteVideoKeyOf(`${id('a')}.mp4`),
      seconds: 12,
      poster: siteVideoKeyOf(`${id('b')}.jpg`),
      subtitles: {}
    }
    const shaped = (shape: unknown): boolean => introVideoDraftSchema.safeParse({ ...draft, shape }).success

    it('is a width and a height of whole numbers in the bounds, both or none', () => {
      expect(shaped({ width: 1080, height: 1920 })).toBe(true)
      expect(shaped({ width: 16, height: 8192 })).toBe(true)
      expect(shaped({ width: 15, height: 1920 })).toBe(false)
      expect(shaped({ width: 1080, height: 8193 })).toBe(false)
      expect(shaped({ width: 1080.5, height: 1920 })).toBe(false)
      expect(shaped({ width: '1080', height: 1920 })).toBe(false)
      expect(shaped({ width: 1080 })).toBe(false)
      expect(shaped({ width: 1080, height: 1920, depth: 3 })).toBe(false)
    })

    it('is none when it is missing or null: a video kept before has none', () => {
      expect(introVideoDraftSchema.parse(draft).shape).toBeNull()
      expect(introVideoDraftSchema.parse({ ...draft, shape: null }).shape).toBeNull()
      expect(introVideosDocumentSchema.parse({ revision: 0, videos: [video('a', ['uk'])] }).videos[0]?.shape).toBeNull()
    })

    it('is in the public words, which are strict, and an API without it gives words without it', () => {
      const words = (introVideos: object[]): unknown => ({
        texts: {},
        questions: null,
        testimonials: null,
        samplesHidden: [],
        introVideos
      })
      const publicVideo = {
        id: id('a'),
        languages: ['uk'],
        type: 'video/mp4',
        video: siteVideoKeyOf(`${id('a')}.mp4`),
        poster: siteVideoKeyOf(`${id('a')}.jpg`),
        subtitles: {}
      }

      expect(
        siteWordsSchema.parse(words([{ ...publicVideo, shape: { width: 720, height: 1280 } }])).introVideos[0]?.shape
      ).toEqual({ width: 720, height: 1280 })
      expect(siteWordsSchema.parse(words([publicVideo])).introVideos[0]?.shape).toBeNull()
      expect(siteWordsSchema.safeParse(words([{ ...publicVideo, shape: { width: 720 } }])).success).toBe(false)
    })
  })

  describe('the players that an admin chose (I-230)', () => {
    const draft = {
      name: 'Intro',
      video: siteVideoKeyOf(`${id('a')}.mp4`),
      seconds: 12,
      poster: siteVideoKeyOf(`${id('b')}.jpg`),
      subtitles: {}
    }
    const chosen = (fields: object): ReturnType<typeof introVideoDraftSchema.safeParse> =>
      introVideoDraftSchema.safeParse({ ...draft, ...fields })

    it('are one of three shapes, each for its own kind of screen', () => {
      const parsed = introVideoDraftSchema.parse({ ...draft, computerPlayer: 'tall', phonePlayer: 'square' })

      expect(parsed).toMatchObject({ computerPlayer: 'tall', phonePlayer: 'square' })
      expect(chosen({ computerPlayer: 'wide', phonePlayer: 'wide' }).success).toBe(true)
    })

    it('are none when missing or null: the one chosen beforehand is worked out each time, and a video kept before has none', () => {
      expect(introVideoDraftSchema.parse(draft)).toMatchObject({ computerPlayer: null, phonePlayer: null })
      expect(chosen({ computerPlayer: null, phonePlayer: null }).success).toBe(true)
      const stored = introVideosDocumentSchema.parse({ revision: 0, videos: [video('a', ['uk'])] }).videos[0]
      expect(stored).toMatchObject({ computerPlayer: null, phonePlayer: null })
    })

    it('are refused when they name no shape of the three', () => {
      expect(chosen({ computerPlayer: 'round' }).success).toBe(false)
      expect(chosen({ phonePlayer: '16:9' }).success).toBe(false)
      expect(chosen({ phonePlayer: 1 }).success).toBe(false)
      expect(chosen({ computerPlayer: '' }).success).toBe(false)
    })

    it('are in the public words, which are strict, and an API without them gives words without them', () => {
      const words = (introVideos: object[]): unknown => ({
        texts: {},
        questions: null,
        testimonials: null,
        samplesHidden: [],
        introVideos
      })
      const publicVideo = {
        id: id('a'),
        languages: ['uk'],
        type: 'video/mp4',
        video: siteVideoKeyOf(`${id('a')}.mp4`),
        poster: siteVideoKeyOf(`${id('a')}.jpg`),
        subtitles: {}
      }

      expect(
        siteWordsSchema.parse(words([{ ...publicVideo, computerPlayer: 'tall', phonePlayer: 'square' }])).introVideos[0]
      ).toMatchObject({ computerPlayer: 'tall', phonePlayer: 'square' })
      expect(siteWordsSchema.parse(words([publicVideo])).introVideos[0]).toMatchObject({
        computerPlayer: null,
        phonePlayer: null
      })
      expect(siteWordsSchema.safeParse(words([{ ...publicVideo, phonePlayer: 'round' }])).success).toBe(false)
    })
  })

  it('reads the words of an API that has no videos yet as words with none', () => {
    expect(
      siteWordsSchema.parse({ texts: {}, questions: null, testimonials: null, samplesHidden: [] }).introVideos
    ).toEqual([])
  })
})
