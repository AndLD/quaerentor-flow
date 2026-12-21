import type { NotificationChannel, NotificationGroup, NotificationKind } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { ChoiceRepository, StoredChoice } from '../application/choice-repository.js'

const GROUP = 'group'
const EVENT = 'event'

export class PrismaChoiceRepository implements ChoiceRepository {
  constructor(private readonly database: Database) {}

  async choicesOf(userIds: readonly string[]): Promise<readonly StoredChoice[]> {
    const rows = await this.database.notificationChoice.findMany({ where: { userId: { in: [...userIds] } } })
    // The store holds what this module wrote
    return rows as StoredChoice[]
  }

  async chooseGroup(
    userId: string,
    channel: NotificationChannel,
    group: NotificationGroup,
    kinds: readonly NotificationKind[],
    enabled: boolean
  ): Promise<void> {
    await this.database.$transaction([
      this.database.notificationChoice.deleteMany({
        where: { userId, channel, scope: EVENT, target: { in: [...kinds] } }
      }),
      this.database.notificationChoice.upsert({
        where: { userId_channel_scope_target: { userId, channel, scope: GROUP, target: group } },
        create: { userId, channel, scope: GROUP, target: group, enabled },
        update: { enabled }
      })
    ])
  }

  async chooseEvent(
    userId: string,
    channel: NotificationChannel,
    kind: NotificationKind,
    enabled: boolean
  ): Promise<void> {
    await this.database.notificationChoice.upsert({
      where: { userId_channel_scope_target: { userId, channel, scope: EVENT, target: kind } },
      create: { userId, channel, scope: EVENT, target: kind, enabled },
      update: { enabled }
    })
  }
}
