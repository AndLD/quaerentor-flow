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
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { BOT_DRAFTS, type BotDrafts, type DraftState } from '../application/bot-drafts.js'
import { BOTS, type Bots } from '../application/bots.js'
import { answerOf, botRefusal } from './bots.controller.js'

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
  read(@CurrentUser() user: User, @Param('botId') botId: string): Answer<BotDraft> {
    return this.drafts.read(user, botId).then((result) => {
      if (!result.ok) throw botRefusal(result.error)
      return draftAnswerOf(result.value)
    })
  }

  @Put()
  save(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(saveDraftSchema)) body: SaveDraft
  ): Answer<BotDraft> {
    return this.drafts.save(user, botId, body).then((result) => {
      if (!result.ok) throw botRefusal(result.error)
      return draftAnswerOf(result.value)
    })
  }

  @Post('publish')
  @HttpCode(200)
  publish(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(publishDraftSchema)) body: PublishDraft
  ): Answer<Bot> {
    return this.drafts.publish(user, botId, body).then((result) => {
      if (!result.ok) throw botRefusal(result.error)
      return answerOf(result.value, this.bots.nextRunOf(result.value))
    })
  }

  @Delete()
  discard(@CurrentUser() user: User, @Param('botId') botId: string): Answer<{ deleted: true }> {
    return this.drafts.discard(user, botId).then((result) => {
      if (!result.ok) throw new NotFoundException('No such bot')
      return { deleted: true as const }
    })
  }
}
