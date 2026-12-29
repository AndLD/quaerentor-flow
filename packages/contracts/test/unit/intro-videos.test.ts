import {
  introVideoDraftSchema,
  introVideoPlacesDocumentSchema,
  introVideosDocumentSchema,
  LONGEST_INTRO_VIDEOS,
  saveIntroPlacesSchema,
  siteVideoContentTypeOf,
  SITE_VIDEO_FILE_NAME,
  siteVideoKeyOf,
  siteVideoPathOf,
  siteWordsSchema
} from '../../src/index.js'

const words = (introVideos: object[], introPlaces?: object[]): unknown => ({
  texts: {},
  questions: null,
  testimonials: null,
  samplesHidden: [],
  introVideos,
  ...(introPlaces === undefined ? {} : { introPlaces })
})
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

  it('takes a language for one shared video at most, and 24 videos at most', () => {
    const valid = { revision: 0, videos: [video('a', ['uk']), video('b', ['en'])] }
    expect(introVideosDocumentSchema.safeParse(valid).success).toBe(true)
    expect(
      introVideosDocumentSchema.safeParse({ revision: 0, videos: [video('a', ['uk']), video('b', ['uk'])] }).success
    ).toBe(false)
    expect(LONGEST_INTRO_VIDEOS).toBe(24)
    const kept = (count: number): object[] =>
      Array.from({ length: count }, (_unused, each) => video(String(each % 10), []))
    expect(introVideosDocumentSchema.safeParse({ revision: 0, videos: kept(24) }).success).toBe(true)
    expect(introVideosDocumentSchema.safeParse({ revision: 0, videos: kept(25) }).success).toBe(false)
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

    it('is in the public words, and an API without it gives words without it', () => {
      const publicVideo = {
        id: id('a'),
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

  describe('the places of a language (I-235)', () => {
    const place = (video: string | null, player: string | null): object => ({ video, player })
    const save = (fields: object): ReturnType<typeof saveIntroPlacesSchema.safeParse> =>
      saveIntroPlacesSchema.safeParse({
        shared: id('a'),
        computer: place(null, null),
        phone: place(null, null),
        revision: 3,
        ...fields
      })

    it('are a shared video, and for each device another video and a player, each none for the shared one and the one chosen beforehand', () => {
      expect(save({}).success).toBe(true)
      expect(save({ computer: place(id('b'), 'tall'), phone: place(id('c'), 'square') }).success).toBe(true)
      expect(save({ shared: null }).success).toBe(true)
      expect(saveIntroPlacesSchema.parse({ shared: id('a'), computer: {}, phone: {}, revision: 0 })).toMatchObject({
        computer: { video: null, player: null },
        phone: { video: null, player: null }
      })
    })

    it('are refused when a player is none of the three shapes, a video is no id, or a key is not known', () => {
      expect(save({ phone: place(null, 'round') }).success).toBe(false)
      expect(save({ computer: place(null, '16:9') }).success).toBe(false)
      expect(save({ computer: place('not-an-id', null) }).success).toBe(false)
      expect(save({ shared: 'nor-this' }).success).toBe(false)
      expect(save({ extra: true }).success).toBe(false)
      expect(save({ revision: -1 }).success).toBe(false)
    })

    it('hold no video of their own for a language that has no shared video', () => {
      expect(save({ shared: null, phone: place(id('b'), null) }).success).toBe(false)
      expect(save({ shared: null, computer: place(id('b'), null) }).success).toBe(false)
      expect(save({ shared: null, computer: place(null, 'tall'), phone: place(null, 'square') }).success).toBe(true)
    })

    it('are a document of their own, which names each language once and which the list never holds', () => {
      const entry = (language: string): object => ({
        language,
        computer: place(null, 'tall'),
        phone: place(id('b'), null)
      })

      expect(introVideoPlacesDocumentSchema.safeParse({ places: [entry('uk'), entry('en')] }).success).toBe(true)
      expect(introVideoPlacesDocumentSchema.safeParse({ places: [entry('uk'), entry('uk')] }).success).toBe(false)
      expect(introVideoPlacesDocumentSchema.safeParse({ places: [entry('xx')] }).success).toBe(false)
      expect(introVideoPlacesDocumentSchema.safeParse({ places: [], revision: 1 }).success).toBe(false)
    })

    it('leave the list as the version before read it: its videos name the shared languages and the two players', () => {
      const stored = introVideosDocumentSchema.parse({ revision: 0, videos: [video('a', ['uk'])] }).videos[0]

      expect(stored).toMatchObject({ languages: ['uk'], computerPlayer: null, phonePlayer: null })
      expect(
        introVideosDocumentSchema.parse({
          revision: 1,
          videos: [{ ...video('a', ['uk']), computerPlayer: 'tall', phonePlayer: 'square' }]
        }).videos[0]
      ).toMatchObject({ computerPlayer: 'tall', phonePlayer: 'square' })
    })

    it('are in the public words, one entry for each language that shows a video, and none from an API that has no places', () => {
      const entry = {
        language: 'uk',
        computer: { video: id('a'), player: null },
        phone: { video: id('b'), player: 'tall' }
      }

      expect(siteWordsSchema.parse(words([], [entry])).introPlaces).toEqual([entry])
      expect(siteWordsSchema.parse(words([])).introPlaces).toEqual([])
      expect(
        siteWordsSchema.safeParse(words([], [{ ...entry, phone: { video: id('b'), player: 'round' } }])).success
      ).toBe(false)
    })
  })

  it('reads the words of an API that has no videos yet as words with none', () => {
    expect(
      siteWordsSchema.parse({ texts: {}, questions: null, testimonials: null, samplesHidden: [] }).introVideos
    ).toEqual([])
  })
})
