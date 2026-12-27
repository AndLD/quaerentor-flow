import { USER_ACCESS } from '../../accounts/index.js'
import { GUEST_ACCESS } from '../../bot-access/index.js'
import type { Database } from '../../database/index.js'
import type { TroubleListeners } from '../application/notifications.js'

/**
 * The editors and the managers of a bot who switched on to be told what goes wrong with it (task 22.5): editors or managers still, whose access does not rest, of a bot that is there and
 * whose owner's account is active and not being deleted, since the bot is shut to its guests otherwise.
 */
export const prismaTroubleListeners =
  (database: Database): TroubleListeners =>
  async (botId) => {
    const rows = await database.botGuest.findMany({
      where: {
        botId,
        access: { in: [GUEST_ACCESS.Editor, GUEST_ACCESS.Manager] as string[] },
        notifyTrouble: true,
        restsSince: null,
        user: { access: USER_ACCESS.Active },
        bot: { deletedAt: null, user: { access: USER_ACCESS.Active, deletion: null } }
      },
      select: { userId: true }
    })
    return rows.map(({ userId }) => userId)
  }
