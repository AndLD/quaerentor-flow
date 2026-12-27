import { BOT_NEED, BotHolder, BotNeeds } from '../../bot-access/index.js'
import type { BotOwner } from '../application/bots.js'
import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post, UseGuards } from '@nestjs/common'
import {
  type BotVersionDetail,
  type BotVersionPage,
  type BotVersionSearch,
  botVersionSearchSchema
} from '@quaerentor/contracts'
import { SignedIn } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { BOT_HISTORY, type BotHistory } from '../application/bot-history.js'

/** The token of the switch that opens the history to users, as the module provides it (`BOT_HISTORY_FOR_USERS`). */
export const BOT_HISTORY_FOR_USERS_OPEN = Symbol('BotHistoryForUsersOpen')

const WHOLE_NUMBER = /^[1-9]\d{0,9}$/

/**
 * The versions of a user's bot and what each changed (the routes `searchBotVersions` and `getBotVersion`); another user's bot is not there, and while the
 * history is closed to users (`BOT_HISTORY_FOR_USERS`, I-222) none is. The admin area reads the history by its own routes.
 */
@Controller('bots/:botId/versions')
@UseGuards(SignedIn)
export class BotHistoryController {
  constructor(
    @Inject(BOT_HISTORY) private readonly history: BotHistory,
    @Inject(BOT_HISTORY_FOR_USERS_OPEN) private readonly open: boolean
  ) {}

  @Post('search')
  @BotNeeds(BOT_NEED.View)
  @HttpCode(200)
  search(
    @BotHolder() owner: BotOwner,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(botVersionSearchSchema)) { after }: BotVersionSearch
  ): Answer<BotVersionPage> {
    if (!this.open) throw new NotFoundException('No such bot')
    return this.history.page(owner.id, botId, after).then((page) => {
      if (page === null) throw new NotFoundException('No such bot')
      return page
    })
  }

  @Get(':version')
  @BotNeeds(BOT_NEED.View)
  get(
    @BotHolder() owner: BotOwner,
    @Param('botId') botId: string,
    @Param('version') version: string
  ): Answer<BotVersionDetail> {
    if (!this.open) throw new NotFoundException('No such version')
    const number = WHOLE_NUMBER.test(version) ? Number(version) : 0
    return this.history.detail(owner.id, botId, number).then((detail) => {
      if (detail === null) throw new NotFoundException('No such version')
      return detail
    })
  }
}
