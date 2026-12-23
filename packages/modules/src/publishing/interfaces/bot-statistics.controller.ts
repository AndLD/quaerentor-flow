import { Controller, Get, Inject, NotFoundException, Param, UseGuards } from '@nestjs/common'
import type { BotStatistics } from '@quaerentor/contracts'
import { z } from 'zod'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { BOTS, type Bots } from '../../bots/index.js'
import type { Answer } from '../../nest/index.js'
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
  get(@CurrentUser() user: User, @Param('botId') botId: string): Answer<BotStatistics> {
    const name = uuid.safeParse(botId).success ? this.bots.nameOf(user.id, botId) : Promise.resolve(undefined)
    return name.then((found) => {
      if (found === undefined) throw new NotFoundException('No such bot')
      return this.statistics.of(botId)
    })
  }
}
