import { BOT_NEED, BotHolder, BotNeeds } from '../../bot-access/index.js'
import type { BotOwner } from '../application/bots.js'
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  UseGuards
} from '@nestjs/common'
import {
  type Bot,
  type BotDraft,
  publishDraftSchema,
  type PublishDraft,
  saveDraftSchema,
  type SaveDraft
} from '@quaerentor/contracts'
import { SignedIn } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { BOT_DRAFTS, type BotDrafts, type DraftState } from '../application/bot-drafts.js'
import { BOTS, type Bots } from '../application/bots.js'
import { answerOf, botRefusal, seenBy } from './bots.controller.js'

const draftAnswerOf = ({ live, draft, base }: DraftState): BotDraft => ({
  draft: draft && {
    revision: draft.revision,
    baseVersion: draft.baseVersion,
    configuration: draft.configuration,
    createdAt: draft.createdAt.toISOString(),
    updatedAt: draft.updatedAt.toISOString()
  },
  live: { version: live.version, configuration: live.configuration },
  base
})

/** The draft of a bot's settings (the routes `getBotDraft` to `discardBotDraft` of the contracts). */
@Controller('bots/:botId/draft')
@UseGuards(SignedIn)
export class BotDraftsController {
  constructor(
    @Inject(BOT_DRAFTS) private readonly drafts: BotDrafts,
    @Inject(BOTS) private readonly bots: Bots
  ) {}

  @Get()
  @BotNeeds(BOT_NEED.Edit)
  read(@BotHolder() owner: BotOwner, @Param('botId') botId: string): Answer<BotDraft> {
    return this.drafts.read(owner, botId).then((result) => {
      if (!result.ok) throw botRefusal(result.error)
      return draftAnswerOf(result.value)
    })
  }

  @Put()
  @BotNeeds(BOT_NEED.Edit)
  save(
    @BotHolder() owner: BotOwner,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(saveDraftSchema)) body: SaveDraft
  ): Answer<BotDraft> {
    return this.drafts.save(owner, botId, body).then((result) => {
      if (!result.ok) throw botRefusal(result.error)
      return draftAnswerOf(result.value)
    })
  }

  @Post('publish')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  publish(
    @BotHolder() owner: BotOwner,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(publishDraftSchema)) body: PublishDraft
  ): Answer<Bot> {
    return this.drafts.publish(owner, botId, body).then(async (result) => {
      if (!result.ok) throw botRefusal(result.error)
      return seenBy(answerOf(result.value, await this.bots.nextRunOf(result.value, owner.by === undefined)), owner)
    })
  }

  @Delete()
  @BotNeeds(BOT_NEED.Edit)
  discard(@BotHolder() owner: BotOwner, @Param('botId') botId: string): Answer<{ deleted: true }> {
    return this.drafts.discard(owner, botId).then((result) => {
      if (!result.ok) throw new NotFoundException('No such bot')
      return { deleted: true as const }
    })
  }
}
