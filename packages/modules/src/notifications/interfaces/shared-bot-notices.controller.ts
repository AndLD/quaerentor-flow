import { Body, Controller, Get, Inject, NotFoundException, Param, Put, UseGuards } from '@nestjs/common'
import {
  type ChooseSharedBotNotice,
  chooseSharedBotNoticeSchema,
  type SharedBotNotice,
  type SharedBotNotices as SharedBotNoticeList
} from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, MaintenanceExempt, ZodValidationPipe } from '../../nest/index.js'
import { SHARED_BOT_NOTICES, type SharedBotNotices } from '../application/shared-bot-notices.js'

/** What an editor chooses to be told of a bot shared with them (task 22.5; the routes `getSharedBotNotices` and `chooseSharedBotNotice`). */
@Controller('notifications/shared-bots')
@MaintenanceExempt()
@UseGuards(SignedIn)
export class SharedBotNoticesController {
  constructor(@Inject(SHARED_BOT_NOTICES) private readonly notices: SharedBotNotices) {}

  @Get()
  list(@CurrentUser() user: User): Answer<SharedBotNoticeList> {
    return this.notices.list(user.id).then((bots) => ({ bots: [...bots] }))
  }

  @Put(':sharedBotId')
  choose(
    @CurrentUser() user: User,
    @Param('sharedBotId') botId: string,
    @Body(new ZodValidationPipe(chooseSharedBotNoticeSchema)) body: ChooseSharedBotNotice
  ): Answer<SharedBotNotice> {
    return this.notices.set(user.id, botId, body.trouble).then((bot) => {
      // The same answer for a bot that is not there, one the user is no editor of, and one whose access rests
      if (bot === null) throw new NotFoundException('No such shared bot')
      return bot
    })
  }
}
