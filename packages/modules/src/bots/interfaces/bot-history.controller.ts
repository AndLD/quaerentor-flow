import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post, UseGuards } from '@nestjs/common'
import {
  type BotVersionDetail,
  type BotVersionPage,
  type BotVersionSearch,
  botVersionSearchSchema,
  MAX_VERSION_NUMBER
} from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { ZodValidationPipe } from '../../nest/index.js'
import { BOT_HISTORY, type BotHistory } from '../application/bot-history.js'

const WHOLE_NUMBER = /^[1-9]\d{0,9}$/

/** The versions of a user's bot and what each changed (the routes `searchBotVersions` and `getBotVersion`); another user's bot is not there. */
@Controller('bots/:botId/versions')
@UseGuards(SignedIn)
export class BotHistoryController {
  constructor(@Inject(BOT_HISTORY) private readonly history: BotHistory) {}

  @Post('search')
  @HttpCode(200)
  async search(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(botVersionSearchSchema)) { after }: BotVersionSearch
  ): Promise<BotVersionPage> {
    const page = await this.history.page(user.id, botId, after)
    if (page === null) throw new NotFoundException('No such bot')
    return page
  }

  @Get(':version')
  async get(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Param('version') version: string
  ): Promise<BotVersionDetail> {
    const detail =
      WHOLE_NUMBER.test(version) && Number(version) <= MAX_VERSION_NUMBER
        ? await this.history.detail(user.id, botId, Number(version))
        : null
    if (detail === null) throw new NotFoundException('No such version')
    return detail
  }
}
