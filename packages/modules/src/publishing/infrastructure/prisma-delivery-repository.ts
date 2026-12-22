import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import type { Delivery, DeliveryRepository } from '../application/delivery-repository.js'
import { DELIVERY_STATE, type DeliveryMessage, type DeliveryState } from '../domain/delivery.js'

interface DeliveryRow {
  readonly runId: string
  readonly destinationId: string
  readonly botId: string
  readonly chat: string
  readonly privateChat: string | null
  readonly messages: unknown
  readonly state: string
  readonly error: string | null
  readonly deliveredAt: Date | null
  readonly deletedAt: Date | null
}

const deliveryOf = (row: DeliveryRow): Delivery => ({
  runId: row.runId,
  destinationId: row.destinationId,
  botId: row.botId,
  chat: row.chat,
  ...(row.privateChat !== null && { privateChat: row.privateChat }),
  messages: row.messages as DeliveryMessage[],
  // Only this repository writes the column, from the typed constants
  state: row.state as DeliveryState,
  ...(row.error !== null && { error: row.error }),
  ...(row.deliveredAt !== null && { deliveredAt: row.deliveredAt }),
  ...(row.deletedAt !== null && { deletedAt: row.deletedAt })
})

const json = (messages: readonly DeliveryMessage[]): Prisma.InputJsonValue =>
  messages as unknown as Prisma.InputJsonValue

export class PrismaDeliveryRepository implements DeliveryRepository {
  constructor(private readonly database: Database) {}

  async open(delivery: Omit<Delivery, 'state'>, at: Date): Promise<Delivery> {
    const { runId, destinationId, botId, chat, messages } = delivery
    const row = await this.database.delivery.upsert({
      where: { runId_destinationId: { runId, destinationId } },
      create: {
        runId,
        destinationId,
        botId,
        chat,
        messages: json(messages),
        state: DELIVERY_STATE.Pending,
        createdAt: at,
        updatedAt: at
      },
      update: {}
    })
    return deliveryOf(row)
  }

  async save(delivery: Delivery, at: Date): Promise<void> {
    const { runId, destinationId, messages, state, error, deliveredAt, deletedAt, privateChat } = delivery
    await this.database.delivery.update({
      where: { runId_destinationId: { runId, destinationId } },
      data: {
        messages: json(messages),
        privateChat: privateChat ?? null,
        state,
        error: error ?? null,
        deliveredAt: deliveredAt ?? null,
        deletedAt: deletedAt ?? null,
        updatedAt: at
      }
    })
  }

  async discard(runId: string): Promise<void> {
    await this.database.delivery.deleteMany({ where: { runId } })
  }

  async ofRun(runId: string): Promise<Delivery[]> {
    const rows = await this.database.delivery.findMany({ where: { runId }, orderBy: { destinationId: 'asc' } })
    return rows.map(deliveryOf)
  }

  async outBefore(botId: string, before: Date): Promise<Delivery[]> {
    const rows = await this.database.delivery.findMany({
      where: {
        botId,
        state: { in: [DELIVERY_STATE.Delivered, DELIVERY_STATE.Partly] },
        deliveredAt: { lt: before }
      },
      orderBy: { deliveredAt: 'asc' }
    })
    return rows.map(deliveryOf)
  }
}
