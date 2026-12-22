import { NOTIFICATION_KIND } from '@quaerentor/kernel/terms'
import type { QueueDefinition } from '@quaerentor/kernel/terms'
import { z } from 'zod'

/**
 * A notice to tell in a user's private chat with the service's Telegram bot (task 24.3): the user's id and what the event named, never a
 * chat or a text; the runner that holds the service bot's token writes the text and finds the chat.
 */
export const chatNoticeJobSchema = z.object({
  userId: z.uuid(),
  kind: z.enum(NOTIFICATION_KIND),
  params: z.record(z.string(), z.union([z.string(), z.number()])).default({})
})
export type ChatNoticeJob = z.infer<typeof chatNoticeJobSchema>

export const chatNoticeQueue: QueueDefinition<ChatNoticeJob> = {
  name: 'chat-notices',
  parse: (value) => chatNoticeJobSchema.parse(value)
}
