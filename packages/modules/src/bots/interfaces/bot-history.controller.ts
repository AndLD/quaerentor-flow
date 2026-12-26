import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post, UseGuards } from '@nestjs/common'
import {
  type BotVersionDetail,
  type BotVersionPage,
  type BotVersionSearch,
  botVersionSearchSchema
} from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { BOT_HISTORY, type BotHistory } from '../application/bot-history.js'

const WHOLE_NUMBER = /^[1-9]\d{0,9}$/

/** The versions of a user's bot and what each changed (the routes `searchBotVersions` and `getBotVersion`); another user's bot is not there. */
@Controller('bots/:botId/versions')
@UseGuards(SignedIn)
export class BotHistoryController {
  constructor(@Inject(BOT_HISTORY) private readonly history: BotHistory) {}

  @Post('search')
  @HttpCode(200)
  search(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(botVersionSearchSchema)) { after }: BotVersionSearch
  ): Answer<BotVersionPage> {
    return this.history.page(user.id, botId, after).then((page) => {
      if (page === null) throw new NotFoundException('No such bot')
      return page
    })
  }

  @Get(':version')
  get(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Param('version') version: string
  ): Answer<BotVersionDetail> {
    const number = WHOLE_NUMBER.test(version) ? Number(version) : 0
    return this.history.detail(user.id, botId, number).then((detail) => {
      if (detail === null) throw new NotFoundException('No such version')
      return detail
    })
  }
}
