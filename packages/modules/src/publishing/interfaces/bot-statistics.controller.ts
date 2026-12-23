import { Controller, Get, Inject, NotFoundException, Param, UseGuards } from '@nestjs/common'
import type { BotStatistics } from '@quaerentor/contracts'
import { z } from 'zod'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { BOTS, type Bots } from '../../bots/index.js'
import { POST_STATISTICS, type PostStatistics } from '../application/post-statistics.js'

const uuid = z.uuid()

/** What happened to a bot's posts, for its user (the route `botStatistics` of the contracts): only a bot of the signed-in user is read. */
@Controller('bots/:botId/statistics')
@UseGuards(SignedIn)
export class BotStatisticsController {
  constructor(
    @Inject(POST_STATISTICS) private readonly statistics: PostStatistics,
    @Inject(BOTS) private readonly bots: Bots
  ) {}

  @Get()
  async get(@CurrentUser() user: User, @Param('botId') botId: string): Promise<BotStatistics> {
    if (!uuid.safeParse(botId).success || (await this.bots.nameOf(user.id, botId)) === undefined)
      throw new NotFoundException('No such bot')
    return this.statistics.of(botId)
  }
}
