import { z } from 'zod'

// The public content of the website that an admin makes visible or hides (task 14.14): a catalog fixed in the code, and what the API says of it.

/** The content that can be hidden, one key each; a page or a section that joins the list adds its key and its entry of the catalog. */
export const CONTENT_KEY = {
  SocialProject: 'social-project'
} as const

export type ContentKey = (typeof CONTENT_KEY)[keyof typeof CONTENT_KEY]

/** Whether an entry is a page of its own or a section of another page. */
export const CONTENT_KIND = { Page: 'page', Section: 'section' } as const

export type ContentKind = (typeof CONTENT_KIND)[keyof typeof CONTENT_KIND]

/** A text in each language of the website. */
export interface ContentText {
  readonly uk: string
  readonly en: string
}

export interface ContentEntry {
  readonly key: ContentKey
  readonly kind: ContentKind
  /** The path of the page, or of the page the section is on, without its language. */
  readonly path: string
  readonly name: ContentText
  readonly description: ContentText
}

/**
 * The entries by key: one each, and a key without its entry does not compile. An entry that no admin switched on is hidden, so a deployment
 * never publishes anything by itself.
 */
const CONTENT_ENTRIES: Readonly<Record<ContentKey, ContentEntry>> = {
  [CONTENT_KEY.SocialProject]: {
    key: CONTENT_KEY.SocialProject,
    kind: CONTENT_KIND.Page,
    path: '/social-project',
    name: { uk: 'Сторінка соціального проєкту', en: 'The social project’s page' },
    description: {
      uk: 'Сторінка про соціальний проєкт, якому допомагає сервіс, і картка на головній сторінці, що веде до неї.',
      en: 'The page of the social project that the service helps, and the card of the landing page that leads to it.'
    }
  }
}

/** The catalog, in the order the admin area lists it. */
export const CONTENT_CATALOG: readonly ContentEntry[] = Object.values(CONTENT_ENTRIES)

export const contentKeySchema = z.enum(CONTENT_KEY)

/** The entry of a key. */
export const contentEntryOf = (key: ContentKey): ContentEntry => CONTENT_ENTRIES[key]

/** How the person who asks may see an entry: as everyone does, or only as an admin who holds `content.preview` does. */
export const CONTENT_ACCESS = { Visible: 'visible', Preview: 'preview' } as const

export type ContentAccessKind = (typeof CONTENT_ACCESS)[keyof typeof CONTENT_ACCESS]

/** What the person who asks may see: the entries they may open, and no other (an entry that is hidden from them is not named). */
export const contentAccessSchema = z.object({
  entries: z.array(z.object({ key: contentKeySchema, access: z.enum(CONTENT_ACCESS) }))
})

/** An entry as the admin area lists it. */
export const contentStateSchema = z.object({
  key: contentKeySchema,
  visible: z.boolean(),
  /** When and by whom it was last switched; nothing for an entry no admin has switched. */
  changedAt: z.iso.datetime().nullable(),
  changedBy: z.object({ id: z.uuid(), email: z.string().nullable() }).nullable()
})

export const contentStateListSchema = z.object({ entries: z.array(contentStateSchema) })

/** The one thing an admin sets of an entry. */
export const setContentVisibilitySchema = z.strictObject({ visible: z.boolean() })

export type ContentAccess = z.infer<typeof contentAccessSchema>
export type ContentState = z.infer<typeof contentStateSchema>
export type ContentStateList = z.infer<typeof contentStateListSchema>
export type SetContentVisibility = z.infer<typeof setContentVisibilitySchema>
