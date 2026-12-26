import { z } from 'zod'
import { timeZoneSchema, topicSchema } from './bot-configuration.js'
import { MEDIA_KIND } from './configuration-terms.js'
import { offeredLanguageSchema } from './languages.js'
import { postTemplateSchema } from './template-schema.js'

/** What a post is shown from before it is saved: a template, the topics it shows, and the language and the time zone of the bot. */
export const postPreviewRequestSchema = z.strictObject({
  language: offeredLanguageSchema,
  timeZone: timeZoneSchema,
  topics: z.array(topicSchema).min(1, 'must hold at least one topic'),
  template: postTemplateSchema
})

/** The kinds of the messages of a post: its media, then its text. */
export const PREVIEW_MESSAGE_KIND = { ...MEDIA_KIND, Text: 'text' } as const

/** The messages a channel would get of a post with sample items, in their order: the address of the media, or a text in Telegram's HTML. */
export const postPreviewSchema = z.object({
  messages: z.array(z.object({ kind: z.enum(PREVIEW_MESSAGE_KIND), body: z.string() }))
})

export type PostPreviewRequest = z.infer<typeof postPreviewRequestSchema>
export type PostPreview = z.infer<typeof postPreviewSchema>
