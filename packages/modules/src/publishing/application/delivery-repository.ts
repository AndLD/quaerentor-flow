import type { DeliveryMessage, DeliveryState } from '../domain/delivery.js'

/** A run's post in one destination. */
export interface Delivery {
  readonly runId: string
  readonly destinationId: string
  readonly botId: string
  readonly chat: string
  /** The private chat that a digest's messages went to; `chat` holds the digest's marker. */
  readonly privateChat?: string
  /** Telegram's id of the reader whose chat this is the delivery of (task 27.2): `chat` then holds the digest's marker too, and the store is the readers'. */
  readonly reader?: string
  readonly messages: readonly DeliveryMessage[]
  readonly state: DeliveryState
  readonly error?: string | undefined
  readonly deliveredAt?: Date
  readonly deletedAt?: Date
}

export interface DeliveryRepository {
  /** The delivery of a run's post to a destination, made with `messages` the first time it is asked for. */
  open(delivery: Omit<Delivery, 'state'>, at: Date): Promise<Delivery>
  /** Saves its messages and state, as soon as a message went out. */
  save(delivery: Delivery, at: Date): Promise<void>
  ofRun(runId: string): Promise<Delivery[]>
  /** Forgets the deliveries of a run, none of whose messages went out: its post is written again. */
  discard(runId: string): Promise<void>
  /** The bot's deliveries that went out before `before` and are not deleted, the oldest first. */
  outBefore(botId: string, before: Date): Promise<Delivery[]>
}

/** What the sending of a run to its readers says of itself. */
export interface ReaderSendingState {
  /** The readers were taken for the run: they are fixed from then on. */
  readonly taken: boolean
  /** Why nothing goes to them, as the sending last saw it. */
  readonly held?: string
}

/** The run's post in the private chats of the readers (task 27.2): each reader's delivery by itself, so that a break sends nothing twice. */
export interface ReaderDeliveryRepository {
  /**
   * Fixes the readers of a run's post, once: the first call makes a delivery with `messages` for each of `readers`, and every later call finds
   * the same ones, whoever has become a reader since. The deliveries come with `reader` set.
   */
  take(
    run: { readonly runId: string; readonly botId: string; readonly destinationId: string },
    readers: readonly string[],
    messages: readonly DeliveryMessage[],
    at: Date
  ): Promise<Delivery[]>
  /** The run's deliveries to readers, in the order of their ids. */
  ofRun(runId: string): Promise<Delivery[]>
  /** Saves a reader's messages and state, as soon as a message went out. */
  save(delivery: Delivery, at: Date): Promise<void>
  /** Fixes the readers of a run as they are, none if none was taken yet: its post is taken down, and no reader who was not taken is sent it later. */
  fix(run: { readonly runId: string; readonly botId: string }, at: Date): Promise<void>
  /** Notes why nothing goes to the readers now, or that something does (`held` undefined). */
  hold(run: { readonly runId: string; readonly botId: string }, held: string | undefined, at: Date): Promise<void>
  /** What the sending of a run to its readers said of itself; none where it was never asked. */
  stateOf(runId: string): Promise<ReaderSendingState | null>
  /** Forgets the readers of a run, none of whose messages went out: its post is written again. */
  discard(runId: string): Promise<void>
}
