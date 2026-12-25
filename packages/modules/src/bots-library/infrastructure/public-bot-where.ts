import { USER_ACCESS } from '../../accounts/index.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { SNAPSHOT_STATUS } from '../application/bots-library-store.js'
import { SEEN_REVIEW_STATES } from '../application/public-rule.js'

/**
 * **When a bot is public**, as a filter of the profiles (task 25.1): the rule of `isPublic`, written for the store, and the only filter that
 * the pages and the endpoints of the bots library use. A test holds it and the rule together, one state at a time.
 */
export const publicBotWhere: Prisma.BotProfileWhereInput = {
  published: true,
  blockedAt: null,
  // What everyone reads is the snapshot (I-199): a bot with none that is public is not public
  snapshots: { some: { status: SNAPSHOT_STATUS.Public } },
  review: { in: [...SEEN_REVIEW_STATES] },
  bot: {
    deletedAt: null,
    user: { access: USER_ACCESS.Active, mayPublish: true, deletion: null }
  },
  // A bot that names its author needs an author with a name
  OR: [{ anonymous: true }, { bot: { user: { name: { not: null } } } }]
}
