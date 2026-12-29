import { DIGEST_CHANNEL } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import type { Delivery, ReaderDeliveryRepository, ReaderSendingState } from '../application/delivery-repository.js'
import { DELIVERY_STATE, type DeliveryMessage, type DeliveryState } from '../domain/delivery.js'

interface ReaderDeliveryRow {
  readonly runId: string
  readonly telegramId: bigint
  readonly destinationId: string
  readonly botId: string
  readonly messages: unknown
  readonly state: string
  readonly error: string | null
  readonly deliveredAt: Date | null
  readonly deletedAt: Date | null
}

const deliveryOf = (row: ReaderDeliveryRow): Delivery => ({
  runId: row.runId,
  destinationId: row.destinationId,
  botId: row.botId,
  // A reader's chat is a digest's: the marker stands for it, and the chat's own id is the reader's
  chat: DIGEST_CHANNEL,
  privateChat: String(row.telegramId),
  reader: String(row.telegramId),
  messages: row.messages as DeliveryMessage[],
  // Only this repository writes the column, from the typed constants
  state: row.state as DeliveryState,
  ...(row.error !== null && { error: row.error }),
  ...(row.deliveredAt !== null && { deliveredAt: row.deliveredAt }),
  ...(row.deletedAt !== null && { deletedAt: row.deletedAt })
})

const json = (messages: readonly DeliveryMessage[]): Prisma.InputJsonValue =>
  messages as unknown as Prisma.InputJsonValue

export class PrismaReaderDeliveryRepository implements ReaderDeliveryRepository {
  constructor(private readonly database: Database) {}

  async take(
    run: { readonly runId: string; readonly botId: string; readonly destinationId: string },
    readers: readonly string[],
    messages: readonly DeliveryMessage[],
    at: Date
  ): Promise<Delivery[]> {
    const { runId, botId, destinationId } = run
    await this.database.$transaction(async (transaction) => {
      // The row's lock, held to the end of this transaction, settles two takers at once: the first fixes the readers, the other finds them fixed
      await transaction.readerSending.upsert({
        where: { runId },
        create: { runId, botId, updatedAt: at },
        update: { updatedAt: at }
      })
      const sending = await transaction.readerSending.findUniqueOrThrow({ where: { runId } })
      if (sending.takenAt !== null) return
      await transaction.readerSending.update({ where: { runId }, data: { takenAt: at, held: null, updatedAt: at } })
      await transaction.readerDelivery.createMany({
        data: readers.map((reader) => ({
          runId,
          telegramId: BigInt(reader),
          destinationId,
          botId,
          messages: json(messages),
          state: DELIVERY_STATE.Pending,
          createdAt: at,
          updatedAt: at
        })),
        skipDuplicates: true
      })
    })
    return this.ofRun(runId)
  }

  async fix(run: { readonly runId: string; readonly botId: string }, at: Date): Promise<void> {
    const { runId, botId } = run
    await this.database.$transaction(async (transaction) => {
      await transaction.readerSending.upsert({
        where: { runId },
        create: { runId, botId, takenAt: at, updatedAt: at },
        update: { updatedAt: at }
      })
      await transaction.readerSending.updateMany({ where: { runId, takenAt: null }, data: { takenAt: at, held: null } })
    })
  }

  async ofRun(runId: string): Promise<Delivery[]> {
    const rows = await this.database.readerDelivery.findMany({ where: { runId }, orderBy: { telegramId: 'asc' } })
    return rows.map(deliveryOf)
  }

  async save(delivery: Delivery, at: Date): Promise<void> {
    if (delivery.reader === undefined) throw new Error('a delivery that is not a reader’s was saved as one')
    const { runId, messages, state, error, deliveredAt, deletedAt } = delivery
    // `updateMany`: a reader whose record an admin deleted meanwhile has no row any more (task 27.6), which ends nothing of the run or of the others' sending
    await this.database.readerDelivery.updateMany({
      where: { runId, telegramId: BigInt(delivery.reader) },
      data: {
        messages: json(messages),
        state,
        error: error ?? null,
        deliveredAt: deliveredAt ?? null,
        deletedAt: deletedAt ?? null,
        updatedAt: at
      }
    })
  }

  async hold(
    run: { readonly runId: string; readonly botId: string },
    held: string | undefined,
    at: Date
  ): Promise<void> {
    const { runId, botId } = run
    await this.database.readerSending.upsert({
      where: { runId },
      create: { runId, botId, held: held ?? null, updatedAt: at },
      update: { held: held ?? null, updatedAt: at }
    })
  }

  async stateOf(runId: string): Promise<ReaderSendingState | null> {
    const row = await this.database.readerSending.findUnique({ where: { runId } })
    if (row === null) return null
    return { taken: row.takenAt !== null, ...(row.held !== null && { held: row.held }) }
  }

  async discard(runId: string): Promise<void> {
    await this.database.readerDelivery.deleteMany({ where: { runId } })
    await this.database.readerSending.deleteMany({ where: { runId } })
  }
}
