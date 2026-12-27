import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type BotGuestList,
  type BotInvitation,
  type BotInvitationList,
  changeGuestAccessSchema,
  type ChangeGuestAccess,
  type InvitationLink,
  type Invited,
  inviteGuestSchema,
  type InviteGuest
} from '@quaerentor/contracts'
import { BOT_NEED, BotHolder, type BotHolding, BotNeeds } from '../../bot-access/index.js'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { ZodValidationPipe } from '../../nest/index.js'
import { emailLanguageOf } from '../../notifications/index.js'
import { BOT_INVITATIONS, BotInvitations, INVITE_REFUSAL } from '../application/bot-invitations.js'
import type { StoredInvitation } from '../application/invitation-store.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string): string {
  if (!UUID.test(value)) throw new NotFoundException('No such invitation')
  return value
}

const answerOf = ({ id, email, access, createdAt, expiresAt }: StoredInvitation): BotInvitation => ({
  id,
  email,
  access,
  createdAt: createdAt.toISOString(),
  expiresAt: expiresAt.toISOString()
})

/** The owner's side of sharing a bot: the invitations that wait, and the guests (task 22.3). Every route is the owner's alone. */
@Controller()
@UseGuards(SignedIn)
@BotNeeds(BOT_NEED.Owner)
export class BotInvitationsController {
  constructor(@Inject(BOT_INVITATIONS) private readonly invitations: BotInvitations) {}

  @Get('bots/:botId/invitations')
  async list(@Param('botId') botId: string): Promise<BotInvitationList> {
    return {
      invitations: (await this.invitations.ofBot(botId)).map(answerOf),
      emailGoesOut: this.invitations.emailGoesOut()
    }
  }

  @Post('bots/:botId/invitations')
  @HttpCode(201)
  async invite(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(inviteGuestSchema)) body: InviteGuest
  ): Promise<Invited> {
    const made = await this.invitations.invite(owner, botId, body)
    if (made === INVITE_REFUSAL.OwnAddress) {
      throw new ConflictException({
        code: API_ERROR_CODE.InvitationOwnAddress,
        message: 'The address is the owner’s own'
      })
    }
    if (made === INVITE_REFUSAL.Limit) {
      throw new HttpException(
        { code: API_ERROR_CODE.InvitationLimit, message: 'The invitations of the day are used up' },
        HttpStatus.TOO_MANY_REQUESTS
      )
    }
    return {
      invitation: answerOf(made),
      link: this.invitations.linkOfNew(made, emailLanguageOf(owner.language)),
      emailGoesOut: this.invitations.emailGoesOut()
    }
  }

  @Get('bots/:botId/invitations/:invitationId/link')
  async link(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Param('invitationId') invitationId: string
  ): Promise<InvitationLink> {
    const link = await this.invitations.linkOf(botId, idOf(invitationId), emailLanguageOf(owner.language))
    if (link === null) throw new NotFoundException('No such invitation')
    return { link }
  }

  @Delete('bots/:botId/invitations/:invitationId')
  async withdraw(
    @Param('botId') botId: string,
    @Param('invitationId') invitationId: string
  ): Promise<{ deleted: true }> {
    if (!(await this.invitations.withdraw(botId, idOf(invitationId)))) throw new NotFoundException('No such invitation')
    return { deleted: true }
  }

  @Get('bots/:botId/guests')
  async guests(@Param('botId') botId: string): Promise<BotGuestList> {
    const guests = await this.invitations.guestsOf(botId)
    return {
      guests: guests.map(({ userId, label, access, since }) => ({
        userId,
        label,
        access,
        since: since.toISOString()
      }))
    }
  }

  @Put('bots/:botId/guests/:userId')
  async change(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(changeGuestAccessSchema)) body: ChangeGuestAccess
  ): Promise<{ deleted: true }> {
    if (!UUID.test(userId) || !(await this.invitations.changeAccess(owner, botId, userId, body.access))) {
      throw new NotFoundException('No such guest')
    }
    return { deleted: true }
  }

  @Delete('bots/:botId/guests/:userId')
  async remove(@Param('botId') botId: string, @Param('userId') userId: string): Promise<{ deleted: true }> {
    if (!UUID.test(userId) || !(await this.invitations.remove(botId, userId))) {
      throw new NotFoundException('No such guest')
    }
    return { deleted: true }
  }
}

/** A guest's way out of a bot that was shared with them: the one route of sharing that a guest calls on the bot. */
@Controller()
@UseGuards(SignedIn)
export class BotLeaveController {
  constructor(@Inject(BOT_INVITATIONS) private readonly invitations: BotInvitations) {}

  @Post('bots/:botId/leave')
  @HttpCode(200)
  @BotNeeds(BOT_NEED.View)
  async leave(
    @CurrentUser() user: User,
    @Param('botId') botId: string
  ): Promise<{ deleted: true }> {
    // The owner has nobody to leave, and a stranger never gets here: the bot is not theirs to see (404 for both)
    if (!(await this.invitations.leave(botId, user.id))) throw new NotFoundException('No such bot')
    return { deleted: true }
  }
}
