import type { PostBlock } from '@quaerentor/kernel'
import { splitPost } from './split-post.js'

/** The kinds of a post's messages: its media, sent first with no caption, then its text (0.1.0's layout). */
export const MESSAGE_KIND = { Photo: 'photo', Video: 'video', Text: 'text' } as const
export type MessageKind = (typeof MESSAGE_KIND)[keyof typeof MESSAGE_KIND]

/** One message of a post in one destination: its body, and its id once the network gave it. */
export interface DeliveryMessage {
  readonly kind: MessageKind
  /** The media's address, or the text in Telegram's HTML. */
  readonly body: string
  readonly id?: number
  /** It got no answer in time: it may have gone out, so it is never sent again (0.1.0's rule, record 0002, rule 3). */
  readonly unknown?: true
}

/** Where a delivery stands. */
export const DELIVERY_STATE = {
  Pending: 'pending',
  Delivered: 'delivered',
  /** Some of its messages went out, others did not: a resend sends the rest. */
  Partly: 'partly',
  /** None went out. */
  Failed: 'failed',
  Deleted: 'deleted'
} as const
export type DeliveryState = (typeof DELIVERY_STATE)[keyof typeof DELIVERY_STATE]

/** The messages of a post: its media first, then its text split by Telegram's limits. */
export function messagesOf(
  blocks: readonly PostBlock[],
  media?: { readonly kind: 'photo' | 'video'; readonly url: string }
): DeliveryMessage[] {
  return [
    ...(media === undefined ? [] : [{ kind: media.kind, body: media.url }]),
    ...splitPost(blocks).map((body) => ({ kind: MESSAGE_KIND.Text, body }))
  ]
}

/** Whether a message is still to be sent: it has no id, and did not go out unanswered. */
export const isUnsent = (message: DeliveryMessage): boolean => message.id === undefined && message.unknown !== true

/** The state of a delivery by its messages. */
export function deliveryStateOf(messages: readonly DeliveryMessage[]): DeliveryState {
  const sent = messages.filter((message) => !isUnsent(message)).length
  if (sent === messages.length) return DELIVERY_STATE.Delivered
  return sent === 0 ? DELIVERY_STATE.Failed : DELIVERY_STATE.Partly
}
