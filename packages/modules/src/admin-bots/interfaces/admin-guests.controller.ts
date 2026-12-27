import { Controller, Delete, Get, Inject, NotFoundException, Param } from '@nestjs/common'
import {
  type AdminGuestEnded,
  type AdminGuestList,
  type AdminSharedBotList,
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION
} from '@quaerentor/contracts'
import { Audited, Requires } from '../../access/index.js'
import type { Answer } from '../../nest/index.js'
import { ADMIN_GUESTS, type AdminGuests } from '../application/admin-guests.js'

/** The guests of a bot and the bots shared with a user, in the admin area (task 22.5): each route names the permission it needs. */
@Controller('admin')
export class AdminGuestsController {
  constructor(@Inject(ADMIN_GUESTS) private readonly guests: AdminGuests) {}

  @Get('bots/:botId/guests')
  @Requires(PERMISSION.BotsView)
  guestsOf(@Param('botId') botId: string): Answer<AdminGuestList> {
    return this.guests.guestsOf(botId).then((guests) => {
      if (guests === null) throw new NotFoundException('No such bot')
      return { guests: [...guests] }
    })
  }

  @Delete('bots/:botId/guests/:userId')
  @Requires(PERMISSION.BotsManage)
  @Audited(AUDIT_ACTION.BotGuestEnd, ({ params }) => ({
    type: AUDIT_TARGET.Bot,
    id: params['botId'] ?? null,
    change: { userId: params['userId'] ?? null }
  }))
  end(@Param('botId') botId: string, @Param('userId') userId: string): Answer<AdminGuestEnded> {
    return this.guests.endAccess(botId, userId).then((ended) => {
      if (!ended) throw new NotFoundException('No such guest')
      return { ended: true }
    })
  }

  @Get('users/:userId/shared-bots')
  @Requires(PERMISSION.UsersView)
  sharedWith(@Param('userId') userId: string): Answer<AdminSharedBotList> {
    return this.guests.sharedWith(userId).then((bots) => {
      if (bots === null) throw new NotFoundException('No such user')
      return { bots: [...bots] }
    })
  }
}
