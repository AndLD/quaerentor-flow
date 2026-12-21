import { DELIVERY_STATE, type DeliveryState, type PostBlock, PostBlockKind } from '@quaerentor/kernel'
import { escapeHtml } from '../../writing/index.js'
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

export { DELIVERY_STATE, type DeliveryState }

/** The bot's name above a digest's post: several bots of a user write to one chat. */
export const nameBlock = (name: string): PostBlock => ({
  kind: PostBlockKind.Lines,
  lines: [`<b>${escapeHtml(name)}</b>`]
})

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

/** Whether sending stopped at a message that got no answer in time: it may be there, which only a person can see. */
export function stoppedUnanswered(messages: readonly DeliveryMessage[]): boolean {
  const first = messages.findIndex(isUnsent)
  return first > 0 && messages[first - 1]?.unknown === true
}

/**
 * Whether the service sends the rest of a delivery itself: something is unsent, it was not taken down, and the channel's last message did
 * not stay unanswered.
 */
export function sendsRestItself(state: DeliveryState, messages: readonly DeliveryMessage[]): boolean {
  return state !== DELIVERY_STATE.Deleted && messages.some(isUnsent) && !stoppedUnanswered(messages)
}

/** Whether something of a delivery's post went out, or may have: a delivery that was taken down had gone out. */
export const wentOut = (state: DeliveryState): boolean =>
  state !== DELIVERY_STATE.Pending && state !== DELIVERY_STATE.Failed

/** The state of a delivery by its messages. */
export function deliveryStateOf(messages: readonly DeliveryMessage[]): DeliveryState {
  const sent = messages.filter((message) => !isUnsent(message)).length
  if (sent === messages.length) return DELIVERY_STATE.Delivered
  return sent === 0 ? DELIVERY_STATE.Failed : DELIVERY_STATE.Partly
}

/** Whether none of a post's messages may be in a channel: none has an id, and none stayed unanswered. */
export const reachedNothing = (messages: readonly DeliveryMessage[]): boolean =>
  messages.every((message) => message.id === undefined && message.unknown !== true)
