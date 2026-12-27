import { BOT_NEED, BotHolder, BotNeeds, type BotHolding } from '../../bot-access/index.js'
import { Controller, HttpCode, Inject, NotFoundException, Param, Post, UseGuards } from '@nestjs/common'
import { SignedIn } from '../../accounts/index.js'
import type { Answer } from '../../nest/index.js'
import { PUBLICATIONS, type Publications } from '../application/publications.js'

const queued = (found: boolean): { queued: true } => {
  if (!found) throw new NotFoundException('No such run')
  return { queued: true }
}

/** A run's posts (the routes `resendRun` and `takeDownRun` of the contracts): the runner does the work. */
@Controller('bots/:botId/runs/:runId')
@UseGuards(SignedIn)
export class PublicationsController {
  constructor(@Inject(PUBLICATIONS) private readonly publications: Publications) {}

  @Post('resend')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  resend(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Param('runId') runId: string
  ): Answer<{ queued: true }> {
    return this.publications.resend(owner, botId, runId).then(queued)
  }

  @Post('take-down')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  takeDown(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Param('runId') runId: string
  ): Answer<{ queued: true }> {
    return this.publications.takeDown(owner, botId, runId).then(queued)
  }
}
