import { Controller, Get, Inject, Param, UseGuards } from '@nestjs/common'
import type { BotGiftList } from '@quaerentor/contracts'
import { BOT_GIFTS, BOT_NEED, BotNeeds } from '../../bot-access/index.js'
import { SignedIn } from '../../accounts/index.js'
import type { Answer } from '../../nest/index.js'
import type { BotGifts } from '../application/manager-notices.js'

/** What guests gave to a bot, and who: the owner and a manager read it (task I-233). It holds no value and no hint of one. */
@Controller()
@UseGuards(SignedIn)
export class BotGiftsController {
  constructor(@Inject(BOT_GIFTS) private readonly gifts: BotGifts) {}

  @Get('bots/:botId/gifts')
  @BotNeeds(BOT_NEED.Manage)
  list(@Param('botId') botId: string): Answer<BotGiftList> {
    return this.gifts.of(botId).then((gifts) => ({
      gifts: gifts.map(({ kind, ref, by, at }) => ({
        kind: kind as BotGiftList['gifts'][number]['kind'],
        ref,
        by,
        at: at.toISOString()
      }))
    }))
  }
}
