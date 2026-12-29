import { z } from 'zod'
import { API_PREFIX } from '../prefix.js'
import { publicIntroPlacesSchema, publicIntroVideoSchema } from './intro-videos.js'

// The words of the website that an admin edits (task 14.10): the texts of the landing page and of the social project's page, the questions and
// answers, and the testimonials, in both languages. What an admin has not set shows the texts the web app ships with; nothing here names them.

export { ASKED_SITE_LANGUAGES, OPTIONAL_SITE_LANGUAGES, SITE_LANGUAGES, type SiteLanguage } from './languages.js'

/** The groups of texts: each is read and saved as a whole, and the social project's is told only to those who may open that page (task 14.14). */
export const SITE_TEXT_SCOPE = { Landing: 'landing', SocialProject: 'social-project' } as const

export type SiteTextScope = (typeof SITE_TEXT_SCOPE)[keyof typeof SITE_TEXT_SCOPE]

export const siteTextScopeSchema = z.enum(SITE_TEXT_SCOPE)

/** The most a text may be, in characters. */
export const LONGEST_SITE_TEXT = 2000

/** A control character: no text of the website holds one, a new line included. */
const CONTROL = /\p{Cc}/u

/**
 * A text of the web app's messages. The messages are ICU messages, so the only braces a text may hold are a placeholder of the message, `{name}`,
 * and no tag opens in one: the web app keeps only the placeholders the shipped message has.
 */
const MESSAGE_TEXT = /^(?:[^{}<>]|\{\w+\})*$/

/** The key of a message that an admin may set: `Landing.how.title`, as the web app's messages are named. */
export const siteTextKeySchema = z
  .string()
  .max(120)
  .regex(/^[A-Za-z]\w*(?:\.\w+)+$/, 'is not the key of a text')

/** The scope a key of a text belongs to, or none for a key that no text of the website has. */
export function siteTextScopeOf(key: string): SiteTextScope | null {
  if (key.startsWith('SocialProject.')) return SITE_TEXT_SCOPE.SocialProject
  // The landing page's card of the social project is as hidden as its page: it is no text of the landing page, which is told to everyone
  if (key.startsWith('Landing.more.social.')) return null
  return key.startsWith('Landing.') || key === 'Site.lead' ? SITE_TEXT_SCOPE.Landing : null
}

const plain = (longest: number): z.ZodString =>
  z
    .string()
    .trim()
    .min(1, 'must not be empty')
    .max(longest)
    .refine((text) => !CONTROL.test(text), 'must not hold a control character')

const messageText = plain(LONGEST_SITE_TEXT).regex(
  MESSAGE_TEXT,
  'may hold the braces of a placeholder only, and no < or >'
)

/** A text in each language that an admin set; a language left out keeps the shipped text. At least one is set. */
export const siteTextSchema = z
  .strictObject({
    uk: messageText.optional(),
    en: messageText.optional(),
    ru: messageText.optional(),
    fr: messageText.optional(),
    de: messageText.optional(),
    pl: messageText.optional()
  })
  .refine((text) => Object.keys(text).length > 0, 'must set a language')

/** The texts an admin set, by message key; a key that is not here shows the shipped text. */
export const siteTextsSchema = z.record(siteTextKeySchema, siteTextSchema)

/** The most entries of a list (the questions, the testimonials). */
export const LONGEST_SITE_LIST = 30

/**
 * A text of a list in each language: Ukrainian and English are always set, and the others only where an admin has written them, because the lists
 * saved before them have none (I-91, 26.5): a page in such a language shows an entry in the one order of the service (`textInLanguage`), never an empty one.
 */
const perLanguage = (
  longest: number
): z.ZodObject<
  {
    uk: z.ZodString
    en: z.ZodString
    ru: z.ZodOptional<z.ZodString>
    fr: z.ZodOptional<z.ZodString>
    de: z.ZodOptional<z.ZodString>
    pl: z.ZodOptional<z.ZodString>
  },
  z.core.$strict
> =>
  z.strictObject({
    uk: plain(longest),
    en: plain(longest),
    ru: plain(longest).optional(),
    fr: plain(longest).optional(),
    de: plain(longest).optional(),
    pl: plain(longest).optional()
  })

/** A question and its answer, in each language. */
export const siteQuestionSchema = z.strictObject({ question: perLanguage(300), answer: perLanguage(LONGEST_SITE_TEXT) })

/** The folder of the testimonials' photos in the file storage, and the name of such a file. */
const PHOTO_FOLDER = 'site'

export const SITE_PHOTO_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/

/** The key of a photo in the file storage, which the store keeps in place of an address. */
export const SITE_PHOTO_KEY = new RegExp(`^${PHOTO_FOLDER}/${SITE_PHOTO_NAME.source.slice(1)}`)

export const sitePhotoKeyOf = (name: string): string => `${PHOTO_FOLDER}/${name}`

/** The path of the API that serves a photo of a key, which the web app shows: no address of the storage is ever kept or told. */
export const sitePhotoPathOf = (key: string): string => `/${API_PREFIX}/files/${key}`

export const SITE_PHOTO_CONTENT_TYPE = 'image/jpeg'

/** A testimonial: who said it and what, in each language, and the key of the person's photo, if there is one. */
export const siteTestimonialSchema = z.strictObject({
  name: perLanguage(120),
  text: perLanguage(1000),
  photo: z.string().regex(SITE_PHOTO_KEY).nullable()
})

/** A list that an admin set, or none: the list that the web app ships with, which shows until an admin saves one. */
export const siteQuestionsSchema = z.strictObject({
  entries: z.array(siteQuestionSchema).max(LONGEST_SITE_LIST).nullable()
})
export const siteTestimonialsSchema = z.strictObject({
  entries: z.array(siteTestimonialSchema).max(LONGEST_SITE_LIST).nullable()
})

/** The samples of the landing page, written by hand (task 14.3), which an admin can hide one by one (task 25.8). */
export const LANDING_SAMPLES = ['news', 'prices', 'tickets'] as const
export type LandingSample = (typeof LANDING_SAMPLES)[number]

const landingSampleSchema = z.enum(LANDING_SAMPLES)

/** The samples an admin hid, each once; none hidden is the page as it was shipped. */
export const siteSamplesSchema = z.strictObject({
  hidden: z
    .array(landingSampleSchema)
    .max(LANDING_SAMPLES.length)
    .refine((hidden) => new Set(hidden).size === hidden.length, 'must name each sample once')
})

/** What the website reads of a group: the texts, and for the landing page the two lists (null: the shipped one) and the samples hidden (none for another group). */
export const siteWordsSchema = z.strictObject({
  texts: siteTextsSchema,
  questions: z.array(siteQuestionSchema).nullable(),
  testimonials: z.array(siteTestimonialSchema).nullable(),
  samplesHidden: siteSamplesSchema.shape.hidden,
  /** The intro videos that some place of the landing page shows (I-166); none for another group, and none from an API that has no videos yet. */
  introVideos: z.array(publicIntroVideoSchema).default([]),
  /** What each language that shows a video shows on a computer and on a phone (I-235), each naming a video of `introVideos`; none from an API that is older than the places. */
  introPlaces: z.array(publicIntroPlacesSchema).default([])
})

/** When and by whom a part of the content was last changed; nothing for a part that no admin has set. */
export const siteChangeSchema = z.strictObject({
  changedAt: z.iso.datetime(),
  changedBy: z.object({ id: z.uuid(), email: z.string().nullable() }).nullable()
})

/** What the editor of the admin area starts from: every group as set, and the last change of each. */
export const siteContentSchema = z.strictObject({
  landing: siteWordsSchema,
  socialProject: z.strictObject({ texts: siteTextsSchema }),
  changes: z.strictObject({
    landing: siteChangeSchema.nullable(),
    socialProject: siteChangeSchema.nullable(),
    questions: siteChangeSchema.nullable(),
    testimonials: siteChangeSchema.nullable(),
    samples: siteChangeSchema.nullable()
  })
})

/** What a save of texts sends: the whole set of a group, which replaces the one before. */
export const saveSiteTextsSchema = z.strictObject({ texts: siteTextsSchema })

/** A picture of a person, in base64: the API checks that it is a JPEG of the size of an avatar. */
export const sitePhotoUploadSchema = z.strictObject({ image: z.string().min(1).max(200_000) })

export const sitePhotoSchema = z.strictObject({ key: z.string().regex(SITE_PHOTO_KEY) })

export type SiteTexts = z.infer<typeof siteTextsSchema>
export type SiteText = z.infer<typeof siteTextSchema>
export type SiteQuestion = z.infer<typeof siteQuestionSchema>
export type SiteTestimonial = z.infer<typeof siteTestimonialSchema>
export type SiteSamples = z.infer<typeof siteSamplesSchema>
export type SiteWords = z.infer<typeof siteWordsSchema>
export type SiteChange = z.infer<typeof siteChangeSchema>
export type SiteContent = z.infer<typeof siteContentSchema>
export type SaveSiteTexts = z.infer<typeof saveSiteTextsSchema>
export type SiteList<T> = { entries: T[] | null }
