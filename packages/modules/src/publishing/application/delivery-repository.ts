import type { DeliveryMessage, DeliveryState } from '../domain/delivery.js'

/** A run's post in one destination. */
export interface Delivery {
  readonly runId: string
  readonly destinationId: string
  readonly botId: string
  readonly chat: string
  /** The private chat that a digest's messages went to; `chat` holds the digest's marker. */
  readonly privateChat?: string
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
