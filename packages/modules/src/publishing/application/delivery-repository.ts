import type { DeliveryMessage, DeliveryState } from '../domain/delivery.js'

/** A run's post in one destination. */
export interface Delivery {
  readonly runId: string
  readonly destinationId: string
  readonly botId: string
  readonly chat: string
  readonly messages: readonly DeliveryMessage[]
  readonly state: DeliveryState
  readonly error?: string | undefined
  readonly retentionDays?: number
  readonly deliveredAt?: Date
  readonly deletedAt?: Date
}

export interface DeliveryRepository {
  /** The delivery of a run's post to a destination, made with `messages` the first time it is asked for. */
  open(delivery: Omit<Delivery, 'state'>, at: Date): Promise<Delivery>
  /** Saves its messages and state, as soon as a message went out. */
  save(delivery: Delivery, at: Date): Promise<void>
  ofRun(runId: string): Promise<Delivery[]>
  /** The deliveries that went out, not deleted, before `before`, of a bot that keeps its posts for a time. */
  keptSince(before: Date): Promise<Delivery[]>
}
