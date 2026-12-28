import {
  Body,
  Controller,
  ConflictException,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  UnprocessableEntityException,
  UseGuards
} from '@nestjs/common'
import {
  type AcceptedInvitation,
  type BotSharing,
  API_ERROR_CODE,
  declineInvitationSchema,
  type MyInvitation,
  type MyInvitationList,
  openInvitationSchema
} from '@quaerentor/contracts'
import { CurrentUser, SignedIn } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  ACCEPT_REFUSAL,
  BOT_INVITATIONS,
  type BotInvitations,
  OPENING,
  ownerLabelOf
} from '../application/bot-invitations.js'
import { HANDOVER_REFUSAL } from '../application/bot-handover.js'
import type { InvitationView } from '../application/invitation-store.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The service of the invitations: named so that the metadata of the decorators holds no class to look for. */
interface Service {
  readonly mine: BotInvitations['mine']
  readonly open: BotInvitations['open']
  readonly accept: BotInvitations['accept']
  readonly decline: BotInvitations['decline']
  readonly sharingOfUser: BotInvitations['sharingOfUser']
}

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string): string {
  if (!UUID.test(value)) throw new NotFoundException('No such invitation')
  return value
}

const PAUSE_REASONS = ['user', 'failures', 'blocked', 'no_chat', 'handover'] as const

/** A stored reason that the cabinet's list knows. */
const pauseReasonOf = (reason: string): (typeof PAUSE_REASONS)[number] =>
  PAUSE_REASONS.find((known) => known === reason) ?? 'user'

const answerOf = (invitation: InvitationView): MyInvitation => ({
  id: invitation.id,
  botName: invitation.botName,
  ownerName: ownerLabelOf(invitation),
  access: invitation.access,
  ...(invitation.keeps !== null && { keeps: invitation.keeps }),
  createdAt: invitation.createdAt.toISOString(),
  expiresAt: invitation.expiresAt.toISOString()
})

/** The bots that others shared with the signed-in user, and the guests of their own (task 22.4). */
@Controller('shared-bots')
@UseGuards(SignedIn)
export class SharedBotsController {
  constructor(@Inject(BOT_INVITATIONS) private readonly invitations: Service) {}

  @Get()
  mine(@CurrentUser() user: { readonly id: string }): Answer<BotSharing> {
    return this.invitations.sharingOfUser(user.id).then(({ shared, counts }) => ({
      shared: shared.map((bot) => ({
        id: bot.id,
        name: bot.name,
        state: bot.state === 'paused' ? 'paused' : 'active',
        ...(bot.pauseReason !== null && { pauseReason: pauseReasonOf(bot.pauseReason) }),
        version: bot.version,
        updatedAt: bot.updatedAt.toISOString(),
        access: bot.access,
        ownerName: bot.ownerLabel
      })),
      guestCounts: Object.fromEntries(counts)
    }))
  }
}

/** The invitations of the signed-in person, which they answer (task 22.3): no answer tells anyone but the invited account what an invitation is. */
@Controller('invitations')
@UseGuards(SignedIn)
export class InvitationsController {
  constructor(@Inject(BOT_INVITATIONS) private readonly invitations: Service) {}

  @Get()
  mine(@CurrentUser() user: { readonly id: string }): Answer<MyInvitationList> {
    return this.invitations.mine(user.id).then((waiting) => ({ invitations: waiting.map(answerOf) }))
  }

  @Post('open')
  @HttpCode(200)
  open(
    @CurrentUser() user: { readonly id: string },
    @Body(new ZodValidationPipe(openInvitationSchema)) body: { readonly token: string }
  ): Answer<MyInvitation> {
    return this.invitations.open(user.id, body.token).then((opening) => {
      if (opening.kind === OPENING.NotFound) throw new NotFoundException('No such invitation')
      if (opening.kind === OPENING.OtherAccount) {
        throw new ForbiddenException({
          code: API_ERROR_CODE.InvitationOtherAccount,
          message: 'The invitation is for another account',
          address: opening.address
        })
      }
      return answerOf(opening.invitation)
    })
  }

  @Post(':invitationId/accept')
  @HttpCode(200)
  accept(
    @CurrentUser() user: { readonly id: string },
    @Param('invitationId') invitationId: string
  ): Answer<AcceptedInvitation> {
    return this.invitations.accept(user.id, idOf(invitationId)).then((accepted) => {
      if (accepted === null) throw new NotFoundException('No such invitation')
      // The offer of a bot waits when the bot cannot be handed over now; the person is told why, and the owner is not
      if (typeof accepted === 'object' && 'refused' in accepted) {
        if (accepted.refused === HANDOVER_REFUSAL.Busy) {
          throw new ConflictException({
            code: API_ERROR_CODE.HandoverBusy,
            message: 'A run of the bot, or a resend of its posts, works: try again when it is done'
          })
        }
        throw new UnprocessableEntityException({
          code: API_ERROR_CODE.HandoverDoesNotFit,
          message: 'The bot does not fit your plan',
          limits: accepted.limits
        })
      }
      // The person is told that the bot has no room for another guest; the owner is not, which would show that the address has an account
      if (accepted === ACCEPT_REFUSAL.NoRoom) {
        throw new UnprocessableEntityException({
          code: API_ERROR_CODE.GuestsLimit,
          message: 'The bot cannot have another guest now'
        })
      }
      return accepted
    })
  }

  @Post(':invitationId/decline')
  @HttpCode(200)
  decline(
    @CurrentUser() user: { readonly id: string },
    @Param('invitationId') invitationId: string,
    @Body(new ZodValidationPipe(declineInvitationSchema)) body: { readonly refuseOwner?: boolean }
  ): Answer<{ deleted: true }> {
    return this.invitations.decline(user.id, idOf(invitationId), body.refuseOwner === true).then((done) => {
      if (!done) throw new NotFoundException('No such invitation')
      return { deleted: true }
    })
  }
}
