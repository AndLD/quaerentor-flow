import { z } from 'zod'
import { API_PREFIX } from '../prefix.js'
import { playerShapeSchema } from './intro-video-player.js'
import { SITE_LANGUAGES } from './languages.js'

// The intro videos of the landing page (I-166): an admin uploads a video for each language of the website, and one video may serve several
// languages. The list is one document of the site's documents; the files are in the file storage, and the API serves them from its own domain.

/** The kinds of file of a video, each sent to the API as the raw body of a request of its own. */
export const SITE_VIDEO_FILE_KIND = { Video: 'video', Poster: 'poster', Subtitles: 'subtitles' } as const

export type SiteVideoFileKind = (typeof SITE_VIDEO_FILE_KIND)[keyof typeof SITE_VIDEO_FILE_KIND]

export const siteVideoFileKindSchema = z.enum(SITE_VIDEO_FILE_KIND)

/** The types of video that browsers play without a conversion. */
export const INTRO_VIDEO_TYPE = { Mp4: 'video/mp4', Webm: 'video/webm' } as const

export type IntroVideoType = (typeof INTRO_VIDEO_TYPE)[keyof typeof INTRO_VIDEO_TYPE]

export const POSTER_CONTENT_TYPE = 'image/jpeg'
export const SUBTITLES_CONTENT_TYPE = 'text/vtt'

/** What each kind of file may be: its media types, its file ending for each type, and the most bytes it may have. */
export const SITE_VIDEO_FILE_SPEC = {
  [SITE_VIDEO_FILE_KIND.Video]: {
    types: { [INTRO_VIDEO_TYPE.Mp4]: 'mp4', [INTRO_VIDEO_TYPE.Webm]: 'webm' } as Readonly<Record<string, string>>,
    longest: 100 * 1024 * 1024
  },
  [SITE_VIDEO_FILE_KIND.Poster]: {
    types: { [POSTER_CONTENT_TYPE]: 'jpg' } as Readonly<Record<string, string>>,
    longest: 512 * 1024
  },
  [SITE_VIDEO_FILE_KIND.Subtitles]: {
    types: { [SUBTITLES_CONTENT_TYPE]: 'vtt' } as Readonly<Record<string, string>>,
    longest: 256 * 1024
  }
} as const

/** The most bytes of a video, which the API counts while the file arrives. */
export const LONGEST_INTRO_VIDEO_BYTES = SITE_VIDEO_FILE_SPEC[SITE_VIDEO_FILE_KIND.Video].longest

/** The most videos that are kept. */
export const LONGEST_INTRO_VIDEOS = 10

/** The longest a video may be, in seconds: the admin area's own reading of the file refuses a longer one. */
export const LONGEST_INTRO_VIDEO_SECONDS = 3600

const FOLDER = 'site-videos'

/** The name of a file of a video, which is also the end of its key and of its address. */
export const SITE_VIDEO_FILE_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm|jpg|vtt)$/

const keyPattern = (endings: string): RegExp =>
  new RegExp(`^${FOLDER}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(${endings})$`)

export const SITE_VIDEO_KEY = keyPattern('mp4|webm')
export const SITE_POSTER_KEY = keyPattern('jpg')
export const SITE_SUBTITLES_KEY = keyPattern('vtt')

export const siteVideoKeyOf = (name: string): string => `${FOLDER}/${name}`

/** The path of the API that serves a file of a video: no address of the storage is ever kept or told. */
export const siteVideoPathOf = (key: string): string => `/${API_PREFIX}/files/${key}`

/** The media type of a video's file, by its name; none for a name that is no video file's. */
export function siteVideoContentTypeOf(name: string): string | null {
  switch (name.slice(name.lastIndexOf('.') + 1)) {
    case 'mp4':
      return INTRO_VIDEO_TYPE.Mp4
    case 'webm':
      return INTRO_VIDEO_TYPE.Webm
    case 'jpg':
      return POSTER_CONTENT_TYPE
    case 'vtt':
      return `${SUBTITLES_CONTENT_TYPE}; charset=utf-8`
    default:
      return null
  }
}

const languageSchema = z.enum(SITE_LANGUAGES)

/** The name of a video, for the admins' list. */
const videoNameSchema = z
  .string()
  .trim()
  .min(1, 'must not be empty')
  .max(120)
  // eslint-disable-next-line no-control-regex
  .refine((text) => !/[\u0000-\u001f\u007f]/.test(text), 'must not hold a control character')

const subtitlesSchema = z.partialRecord(languageSchema, z.string().regex(SITE_SUBTITLES_KEY))

const secondsSchema = z.number().int().min(1).max(LONGEST_INTRO_VIDEO_SECONDS)

/** The least and the most pixels a side of a video may have in the shape that is kept: the admin's browser reads them, and no real video is outside. */
export const SHORTEST_VIDEO_SIDE = 16
export const LONGEST_VIDEO_SIDE = 8192

const sideSchema = z.number().int().min(SHORTEST_VIDEO_SIDE).max(LONGEST_VIDEO_SIDE)

/**
 * The shape of a video (I-229): its width and height in pixels, as the admin's browser read them, which the landing page needs in its first HTML so that
 * the player has the video's shape before anything loads. None for a video that was kept before, whose shape the service tells from its poster, and for
 * a document that has no shape: the figure is 16:9 then.
 */
export const videoShapeSchema = z.strictObject({ width: sideSchema, height: sideSchema })

const shapeSchema = videoShapeSchema.nullable().default(null)

/** The player that an admin chose for a computer and a tablet, or for a phone (I-230); none where they chose none: the one chosen beforehand is worked out each time. */
const chosenPlayerSchema = playerShapeSchema.nullable().default(null)

const languagesSchema = z
  .array(languageSchema)
  .max(SITE_LANGUAGES.length)
  .refine((languages) => new Set(languages).size === languages.length, 'must name each language once')

/** What an admin sends for a video: its name, its files (the keys that the uploads answered), and its length, which only the admin area can read. */
export const introVideoDraftSchema = z.strictObject({
  name: videoNameSchema,
  video: z.string().regex(SITE_VIDEO_KEY),
  seconds: secondsSchema,
  shape: shapeSchema,
  computerPlayer: chosenPlayerSchema,
  phonePlayer: chosenPlayerSchema,
  poster: z.string().regex(SITE_POSTER_KEY),
  subtitles: subtitlesSchema
})

/** A video that is saved again: the draft and the languages that show it; a language shows one video at most, so one named here leaves the video that had it. */
export const introVideoUpdateSchema = introVideoDraftSchema.extend({ languages: languagesSchema })

/** What a save of a video sends: the video, and the revision of the list that the admin's page was made from, so that a change made meanwhile by another admin is not undone. */
export const saveIntroVideoSchema = introVideoUpdateSchema.extend({ revision: z.number().int().min(0) })

/** A video as it is kept. */
export const introVideoSchema = introVideoUpdateSchema.extend({
  id: z.uuid(),
  type: z.enum(INTRO_VIDEO_TYPE),
  bytes: z.number().int().min(1).max(LONGEST_INTRO_VIDEO_BYTES)
})

/** The document: its revision rises with each save, so that two admins who save at once do not lose each other's change. */
export const introVideosDocumentSchema = z
  .strictObject({
    revision: z.number().int().min(0),
    videos: z.array(introVideoSchema).max(LONGEST_INTRO_VIDEOS)
  })
  .refine(
    ({ videos }) => {
      const shown = videos.flatMap(({ languages }) => languages)
      return new Set(shown).size === shown.length
    },
    { error: 'a language shows one video at most' }
  )

/** What the landing page needs of a video that a language shows. */
export const publicIntroVideoSchema = z.strictObject({
  id: z.uuid(),
  languages: languagesSchema,
  type: z.enum(INTRO_VIDEO_TYPE),
  video: z.string().regex(SITE_VIDEO_KEY),
  /** The shape of the video, or none where it cannot be told; a website that is older than this field has none, which is why it is not required. */
  shape: shapeSchema,
  /** What an admin chose for the player on a computer and on a phone, none where they chose none (see `playersOf`); a website older than these fields has none. */
  computerPlayer: chosenPlayerSchema,
  phonePlayer: chosenPlayerSchema,
  poster: z.string().regex(SITE_POSTER_KEY),
  subtitles: subtitlesSchema
})

/** What the editor of the admin area starts from, and what each change answers. */
export const adminIntroVideosSchema = z.strictObject({
  /** Whether the service keeps files at all: none is configured when false, and the page offers no upload. */
  keeps: z.boolean(),
  /** The revision of the list, which a save of a video names; none while no video was ever added. */
  revision: z.number().int().min(0).nullable(),
  change: z
    .strictObject({
      changedAt: z.iso.datetime(),
      changedBy: z.object({ id: z.uuid(), email: z.string().nullable() }).nullable()
    })
    .nullable(),
  videos: z.array(introVideoSchema)
})

/** What an upload answers: the key that a video then names. */
export const siteVideoFileSchema = z.strictObject({ key: z.string(), bytes: z.number().int().min(1) })

export const siteVideoFileNameParamSchema = z.string().regex(SITE_VIDEO_FILE_NAME)

export type VideoShape = z.infer<typeof videoShapeSchema>
export type IntroVideo = z.infer<typeof introVideoSchema>
export type IntroVideoDraft = z.infer<typeof introVideoDraftSchema>
export type SaveIntroVideo = z.infer<typeof saveIntroVideoSchema>
export type IntroVideoUpdate = z.infer<typeof introVideoUpdateSchema>
export type PublicIntroVideo = z.infer<typeof publicIntroVideoSchema>
export type AdminIntroVideos = z.infer<typeof adminIntroVideosSchema>
export type SiteVideoFile = z.infer<typeof siteVideoFileSchema>
