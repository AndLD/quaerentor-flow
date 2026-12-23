import type { QueueDefinition } from '@quaerentor/kernel/terms'
export {
  FEED_MISSING,
  FEED_STATE,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  type FeedMissing,
  type FeedState,
  type LibraryKind,
  type LibraryVisibility
} from '@quaerentor/kernel/terms'
import { z } from 'zod'

/** The tags of an entry: its topics, its country, its language and its kind of content; the model proposes them, the admins correct them. */
export const libraryTagsSchema = z.object({
  topics: z.array(z.string().trim().min(1).max(40)).max(5),
  country: z.string().trim().min(2).max(40).nullable(),
  language: z.string().trim().min(2).max(40).nullable(),
  content: z.string().trim().min(1).max(40).nullable()
})
export type LibraryTags = z.infer<typeof libraryTagsSchema>

/**
 * The library's own work in the runners: the periodic check of the feeds, the tags proposed for a new entry, the outlets of the items a run
 * kept, and the periodic search of the feeds of the outlets that need one (I-43).
 */
export const LIBRARY_TASK = {
  CheckFeeds: 'check-feeds',
  ProposeTags: 'propose-tags',
  FindOutlets: 'find-outlets',
  FindFeeds: 'find-feeds'
} as const

export const libraryJobSchema = z.discriminatedUnion('task', [
  z.object({ task: z.literal(LIBRARY_TASK.CheckFeeds) }),
  z.object({ task: z.literal(LIBRARY_TASK.ProposeTags), entryId: z.uuid(), userId: z.uuid() }),
  z.object({ task: z.literal(LIBRARY_TASK.FindOutlets), runId: z.uuid() }),
  /** The search of the feeds that are due, or of the one outlet an admin asked for, due or not. */
  z.object({ task: z.literal(LIBRARY_TASK.FindFeeds), entryId: z.uuid().optional() })
])
export type LibraryJob = z.infer<typeof libraryJobSchema>

/** The queue of the library's work, which every runner consumes. */
export const libraryQueue: QueueDefinition<LibraryJob> = {
  name: 'library',
  parse: (value) => libraryJobSchema.parse(value)
}
