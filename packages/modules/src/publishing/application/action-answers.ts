import { NOTIFICATION_KIND, type NoticeParams, type Notifier } from '@quaerentor/kernel'
import type { Bots } from '../../bots/index.js'
import { DELIVERY_STATE, type DeliveryMessage, isUnsent } from '../domain/delivery.js'
import type { Delivery } from './delivery-repository.js'
import type { LeftOfRun } from './run-eraser.js'

/**
 * What the runner tells the person who asked for a clearing, a resend or a take-down (I-115): the job is queued, so its outcome comes
 * after, in the bell. The website's words for each outcome are under `Notifications.outcomes`, by the kind and the outcome.
 */
export const ANSWER_OUTCOME = {
  /** The messages are down, and the run with all it left is deleted. */
  Cleared: 'cleared',
  /** The same, but the store still holds something with the run's id: `left` names the tables. */
  ClearedWithLeft: 'cleared_left',
  /** A run of the bot works, so nothing was touched. */
  Running: 'running',
  /** There is no such run: it is cleared already. */
  Gone: 'gone',
  /** A message of the run's post could not be deleted: the store is untouched, and the clearing may be asked again. */
  MessageKept: 'message_kept',
  /** What a resend sent: all it had to send. */
  Sent: 'sent',
  /** What a resend sent, while some messages are still missing in `channels`. */
  SentPartly: 'sent_partly',
  /** The post is whole already: nothing is missing in any channel. */
  Whole: 'whole',
  /** The run is in a state that cannot be sent again (it works, or it was cleared). */
  NotResendable: 'not_resendable',
  /** The post written again was left out by the language check. */
  Rejected: 'rejected',
  /** The post could not be written again. */
  NotWritten: 'not_written',
  /** The messages are deleted from every channel that had them. */
  TakenDown: 'taken_down',
  /** Some messages could not be deleted, in `channels`. */
  TakenDownPartly: 'taken_down_partly',
  /** No channel holds a message of the post. */
  NothingToTakeDown: 'nothing_to_take_down',
  /** The job failed on every try. */
  Failed: 'failed'
} as const
export type AnswerOutcome = (typeof ANSWER_OUTCOME)[keyof typeof ANSWER_OUTCOME]

/** The kinds that tell the outcomes, by what was asked. */
export const ANSWER_KIND = {
  Clear: NOTIFICATION_KIND.RunCleared,
  Resend: NOTIFICATION_KIND.PostResent,
  TakeDown: NOTIFICATION_KIND.PostTakenDown
} as const
type AnswerKind = (typeof ANSWER_KIND)[keyof typeof ANSWER_KIND]

/** The outcome of a job, with the numbers and the reason that its words name. */
export interface ActionAnswer {
  readonly kind: AnswerKind
  readonly outcome: AnswerOutcome
  readonly params?: NoticeParams
}

/** The run an answer is about; `userId` is the owner of the bot, which names it. */
export interface AnsweredRun {
  readonly id: string
  readonly userId: string
  readonly botId: string
}

/** How many messages of a delivery went out. */
export const sentMessages = (messages: readonly DeliveryMessage[]): number =>
  messages.filter((message) => message.id !== undefined).length

/** How many messages of the deliveries are in their channels. */
export const messagesOut = (deliveries: readonly Delivery[]): number =>
  deliveries.reduce((count, { messages }) => count + sentMessages(messages), 0)

/** The label of a channel in a line of an answer: a reader's chat is never named, so the readers stand in one entry. */
export const READERS_LABEL = 'readers'

/** "channel (n)" for each entry, the readers' in one that names nobody. */
export function channelsLine(entries: readonly { readonly delivery: Delivery; readonly count: number }[]): string {
  const readers = entries.filter(({ delivery }) => delivery.reader !== undefined)
  const line = entries
    .filter(({ delivery }) => delivery.reader === undefined)
    .map(({ delivery, count }) => `${delivery.chat} (${String(count)})`)
  if (readers.length > 0)
    line.push(`${READERS_LABEL} (${String(readers.reduce((total, { count }) => total + count, 0))})`)
  return line.join(', ')
}

/** The channels that miss messages the service may still send, as "channel (n)" in a line, the first reason, and how many are missing. */
export function missingIn(deliveries: readonly Delivery[]): { channels: string; missing: number; reason?: string } {
  const gaps = deliveries
    .filter(({ state }) => state !== DELIVERY_STATE.Deleted)
    .map((delivery) => ({ delivery, count: delivery.messages.filter(isUnsent).length }))
    .filter(({ count }) => count > 0)
  const reason = gaps.find(({ delivery }) => delivery.error !== undefined)?.delivery.error
  return {
    channels: channelsLine(gaps),
    missing: gaps.reduce((total, { count }) => total + count, 0),
    ...(reason !== undefined && { reason })
  }
}

/** The tables the store still holds something of a cleared run in, as a line. */
export const leftLine = (left: LeftOfRun): string => left.join(', ')

/** Tells the person who asked what their job came to; nothing when the job names none. Never fails the job: the notifier does not. */
export async function tellAnswer(
  notifier: Notifier,
  bots: Pick<Bots, 'nameOf'>,
  askedBy: string | undefined,
  run: AnsweredRun | null,
  runId: string,
  { kind, outcome, params }: ActionAnswer
): Promise<void> {
  if (askedBy === undefined) return
  // A name that cannot be read, or a run that is gone, leaves the notification without it
  const botName = run === null ? undefined : await bots.nameOf(run.userId, run.botId).catch(() => undefined)
  await notifier.tell(askedBy, {
    kind,
    params: {
      outcome,
      runId,
      ...(run !== null && { botId: run.botId }),
      ...(botName !== undefined && { botName }),
      ...params
    }
  })
}
