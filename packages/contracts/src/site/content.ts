import { z } from 'zod'

// The public content of the website that an admin makes visible or hides (task 14.14): a catalog fixed in the code, and what the API says of it.

/** The content that can be hidden, one key each; a page or a section that joins the list adds its key and its entry of the catalog. */
export const CONTENT_KEY = {
  SocialProject: 'social-project',
  /** The bots library (task 25.3): its list at `/bots-library`, and the page of a bot under it (task 25.4). */
  BotsLibrary: 'bots-library'
} as const

export type ContentKey = (typeof CONTENT_KEY)[keyof typeof CONTENT_KEY]

/**
 * Every key of the catalog, in the order the admin area lists them. The catalog's names, descriptions and paths are the web app's, server-side
 * only (`apps/web/src/lib/site/content-catalog.ts`): nothing that names hidden content is in a module that a browser loads or in the API's
 * published document, which says a key is text.
 */
export const CONTENT_KEYS: readonly ContentKey[] = Object.values(CONTENT_KEY)

export const contentKeySchema = z.enum(CONTENT_KEY)

/** How the person who asks may see an entry: as everyone does, or only as an admin who holds `content.preview` does. */
export const CONTENT_ACCESS = { Visible: 'visible', Preview: 'preview' } as const

export type ContentAccessKind = (typeof CONTENT_ACCESS)[keyof typeof CONTENT_ACCESS]

/** What the person who asks may see: the entries they may open, and no other (an entry that is hidden from them is not named). */
export const contentAccessSchema = z.object({
  entries: z.array(z.object({ key: z.string(), access: z.enum(CONTENT_ACCESS) }))
})

/** An entry as the admin area lists it. */
export const contentStateSchema = z.object({
  key: z.string(),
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
