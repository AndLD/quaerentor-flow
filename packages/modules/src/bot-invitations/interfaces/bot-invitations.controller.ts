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
  UnprocessableEntityException,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type BotGuestList,
  type BotInvitation,
  type BotInvitationList,
  type BotStanding,
  changeGuestAccessSchema,
  type HandBotOver,
  handBotOverSchema,
  type InvitationLink,
  type Invited,
  inviteGuestSchema
} from '@quaerentor/contracts'
import { BOT_ACCESS, BOT_NEED, type BotHolding, BotHolder, BotNeeds, type GuestAccess } from '../../bot-access/index.js'
import { CurrentUser, SignedIn } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { emailLanguageOf } from '../../notifications/index.js'
import { BOT_INVITATIONS, type BotInvitations, INVITE_REFUSAL } from '../application/bot-invitations.js'
import type { StoredInvitation } from '../application/invitation-store.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The service of the invitations: named so that the metadata of the decorators holds no class to look for. */
interface Service {
  readonly ofBot: BotInvitations['ofBot']
  readonly emailGoesOut: BotInvitations['emailGoesOut']
  readonly invite: BotInvitations['invite']
  readonly handOver: BotInvitations['handOver']
  readonly linkOfNew: BotInvitations['linkOfNew']
  readonly linkOf: BotInvitations['linkOf']
  readonly withdraw: BotInvitations['withdraw']
  readonly guestsOf: BotInvitations['guestsOf']
  readonly changeAccess: BotInvitations['changeAccess']
  readonly remove: BotInvitations['remove']
  readonly leave: BotInvitations['leave']
  readonly standingOf: BotInvitations['standingOf']
}

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string): string {
  if (!UUID.test(value)) throw new NotFoundException('No such invitation')
  return value
}

interface Deleted {
  readonly deleted: true
}

/** The answer of an ending: done, or 404 for what was not there. */
const deletedOrNot =
  (what: string) =>
  (done: boolean): Deleted => {
    if (!done) throw new NotFoundException(what)
    return { deleted: true }
  }

const answerOf = ({ id, email, access, keeps, createdAt, expiresAt }: StoredInvitation): BotInvitation => ({
  id,
  email,
  access,
  ...(keeps !== null && { keeps }),
  createdAt: createdAt.toISOString(),
  expiresAt: expiresAt.toISOString()
})

/** The owner's side of sharing a bot: the invitations that wait, and the guests (task 22.3). Every route is the owner's alone. */
@Controller()
@UseGuards(SignedIn)
@BotNeeds(BOT_NEED.Owner)
export class BotInvitationsController {
  constructor(@Inject(BOT_INVITATIONS) private readonly invitations: Service) {}

  @Get('bots/:botId/invitations')
  list(@Param('botId') botId: string): Answer<BotInvitationList> {
    return Promise.all([this.invitations.ofBot(botId), this.invitations.emailGoesOut()]).then(
      ([waiting, emailGoesOut]) => ({ invitations: waiting.map(answerOf), emailGoesOut })
    )
  }

  @Post('bots/:botId/invitations')
  @HttpCode(201)
  invite(
    @BotHolder() owner: { readonly id: string; readonly language: string },
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(inviteGuestSchema))
    body: { readonly email: string; readonly access: GuestAccess }
  ): Answer<Invited> {
    return this.invitations.invite(owner, botId, body).then((made) => this.answered(made, owner.language))
  }

  /** Offers the bot itself to a person, with what the owner stays as (task 22.6): made, answered and ended as an invitation is. */
  @Post('bots/:botId/handover')
  @HttpCode(201)
  handOver(
    @BotHolder() owner: { readonly id: string; readonly language: string },
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(handBotOverSchema)) body: HandBotOver
  ): Answer<Invited> {
    return this.invitations.handOver(owner, botId, body).then((made) => this.answered(made, owner.language))
  }

  private async answered(made: Awaited<ReturnType<Service['invite']>>, language: string): Promise<Invited> {
    if (made === INVITE_REFUSAL.OwnAddress) {
      throw new ConflictException({
        code: API_ERROR_CODE.InvitationOwnAddress,
        message: 'The address is the owner’s own'
      })
    }
    if (made === INVITE_REFUSAL.NotOwner) throw new NotFoundException('No such bot')
    if (made === INVITE_REFUSAL.Limit) {
      throw new HttpException(
        { code: API_ERROR_CODE.InvitationLimit, message: 'The invitations of the day are used up' },
        HttpStatus.TOO_MANY_REQUESTS
      )
    }
    if (made === INVITE_REFUSAL.NoRoom) {
      throw new UnprocessableEntityException({
        code: API_ERROR_CODE.GuestsLimit,
        message: 'The bot is shared with as many people as the plan allows'
      })
    }
    return {
      invitation: answerOf(made),
      link: this.invitations.linkOfNew(made, emailLanguageOf(language)),
      emailGoesOut: await this.invitations.emailGoesOut()
    }
  }

  @Get('bots/:botId/invitations/:invitationId/link')
  link(
    @BotHolder() owner: { readonly id: string; readonly language: string },
    @Param('botId') botId: string,
    @Param('invitationId') invitationId: string
  ): Answer<InvitationLink> {
    return this.invitations.linkOf(botId, idOf(invitationId), emailLanguageOf(owner.language)).then((link) => {
      if (link === null) throw new NotFoundException('No such invitation')
      return { link }
    })
  }

  @Delete('bots/:botId/invitations/:invitationId')
  withdraw(@Param('botId') botId: string, @Param('invitationId') invitationId: string): Answer<Deleted> {
    return this.invitations.withdraw(botId, idOf(invitationId)).then(deletedOrNot('No such invitation'))
  }

  @Get('bots/:botId/guests')
  guests(@Param('botId') botId: string): Answer<BotGuestList> {
    return this.invitations.guestsOf(botId).then((guests) => ({
      guests: guests.map(({ userId, label, access, since, restsSince }) => ({
        userId,
        label,
        access,
        since: since.toISOString(),
        resting: restsSince !== null
      }))
    }))
  }

  @Put('bots/:botId/guests/:userId')
  change(
    @Param('botId') botId: string,
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(changeGuestAccessSchema)) body: { readonly access: GuestAccess }
  ): Answer<Deleted> {
    return this.invitations.changeAccess(botId, idOf(userId), body.access).then(deletedOrNot('No such guest'))
  }

  @Delete('bots/:botId/guests/:userId')
  remove(@Param('botId') botId: string, @Param('userId') userId: string): Answer<Deleted> {
    return this.invitations.remove(botId, idOf(userId)).then(deletedOrNot('No such guest'))
  }
}

/** A guest's way out of a bot that was shared with them: the one route of sharing that a guest calls on the bot. */
@Controller()
@UseGuards(SignedIn)
export class BotLeaveController {
  constructor(@Inject(BOT_INVITATIONS) private readonly invitations: Service) {}

  @Post('bots/:botId/leave')
  @HttpCode(200)
  @BotNeeds(BOT_NEED.View)
  leave(@CurrentUser() user: { readonly id: string }, @Param('botId') botId: string): Answer<Deleted> {
    // The owner has nobody to leave, and a stranger never gets here: the bot is not theirs to see (404 for both)
    return this.invitations.leave(botId, user.id).then(deletedOrNot('No such bot'))
  }

  /** What the signed-in person is to the bot, for the cabinet's pages: the one read that every access has, whatever else it may do. */
  @Get('bots/:botId/standing')
  @BotNeeds(BOT_NEED.View)
  standing(@BotHolder() holder: BotHolding, @Param('botId') botId: string): Answer<BotStanding> {
    const access = holder.botAccess ?? BOT_ACCESS.Owner
    return this.invitations.standingOf(holder.by ?? holder.id, botId, access).then((standing) => {
      if (standing === null) throw new NotFoundException('No such bot')
      return {
        access: standing.access,
        ownerName: standing.ownerName,
        guests: standing.guests,
        lastSaved: standing.lastSaved && {
          ...standing.lastSaved,
          at: standing.lastSaved.at.toISOString()
        }
      }
    })
  }
}
