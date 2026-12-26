import type { Database } from '../../database/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { SNAPSHOT_STATUS } from '../application/bots-library-store.js'
import type { ImageViewer, PictureStore } from '../application/picture-readers.js'
import { publicBotWhere } from './public-bot-where.js'

/** A snapshot of a bot, in one of the statuses, that shows the key as its image or its cover. */
const snapshotShowing = (key: string, statuses: readonly string[]): Prisma.BotSnapshotWhereInput => ({
  status: { in: [...statuses] },
  OR: [{ imageKey: key }, { coverImageKey: key }]
})

/** Who may read a picture, from the profiles and the snapshots of the bots (I-194). */
export class PrismaPictureStore implements PictureStore {
  constructor(private readonly database: Database) {}

  async isOpen(key: string): Promise<boolean> {
    // The one rule of the library, and the public snapshot is the one that shows the key
    const found = await this.database.botProfile.findFirst({
      where: { AND: [publicBotWhere, { snapshots: { some: snapshotShowing(key, [SNAPSHOT_STATUS.Public]) } }] },
      select: { botId: true }
    })
    return found !== null
  }

  async isReadBy(key: string, viewer: ImageViewer): Promise<boolean> {
    const shownBySnapshot = {
      snapshots: { some: snapshotShowing(key, [SNAPSHOT_STATUS.Public, SNAPSHOT_STATUS.Waiting]) }
    }
    const where: Prisma.BotProfileWhereInput[] = []
    if (viewer.userId !== null) {
      where.push({
        bot: { userId: viewer.userId, deletedAt: null },
        OR: [{ imageKey: key }, { coverImageKey: key }, shownBySnapshot]
      })
    }
    if (viewer.reviewsLibrary) where.push({ bot: { deletedAt: null }, ...shownBySnapshot })
    if (where.length === 0) return false
    const found = await this.database.botProfile.findFirst({ where: { OR: where }, select: { botId: true } })
    return found !== null
  }
}
