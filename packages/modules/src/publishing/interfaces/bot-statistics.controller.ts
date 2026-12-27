import { BOT_NEED, BotHolder, BotNeeds, type BotHolding } from '../../bot-access/index.js'
import { Controller, Get, Inject, NotFoundException, Param, UseGuards } from '@nestjs/common'
import type { BotStatistics } from '@quaerentor/contracts'
import { z } from 'zod'
import { SignedIn } from '../../accounts/index.js'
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
  @BotNeeds(BOT_NEED.View)
  get(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Answer<BotStatistics> {
    const name = uuid.safeParse(botId).success ? this.bots.nameOf(owner.id, botId) : Promise.resolve(undefined)
    return name.then((found) => {
      if (found === undefined) throw new NotFoundException('No such bot')
      return this.statistics.of(botId)
    })
  }
}
