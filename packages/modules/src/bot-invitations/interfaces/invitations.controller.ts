import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  UseGuards
} from '@nestjs/common'
import {
  type AcceptedInvitation,
  API_ERROR_CODE,
  declineInvitationSchema,
  type DeclineInvitation,
  type MyInvitation,
  type MyInvitationList,
  openInvitationSchema,
  type OpenInvitation
} from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { ZodValidationPipe } from '../../nest/index.js'
import { BOT_INVITATIONS, BotInvitations, OPENING, ownerLabelOf } from '../application/bot-invitations.js'
import type { InvitationView } from '../application/invitation-store.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** An id of the path, or 404 for one that cannot be an id. */
function idOf(value: string): string {
  if (!UUID.test(value)) throw new NotFoundException('No such invitation')
  return value
}

const answerOf = (invitation: InvitationView): MyInvitation => ({
  id: invitation.id,
  botName: invitation.botName,
  ownerName: ownerLabelOf(invitation),
  access: invitation.access,
  createdAt: invitation.createdAt.toISOString(),
  expiresAt: invitation.expiresAt.toISOString()
})

/** The invitations of the signed-in person, which they answer (task 22.3): no answer tells anyone but the invited account what an invitation is. */
@Controller('invitations')
@UseGuards(SignedIn)
export class InvitationsController {
  constructor(@Inject(BOT_INVITATIONS) private readonly invitations: BotInvitations) {}

  @Get()
  async mine(@CurrentUser() user: User): Promise<MyInvitationList> {
    return { invitations: (await this.invitations.mine(user.id)).map(answerOf) }
  }

  @Post('open')
  @HttpCode(200)
  async open(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(openInvitationSchema)) body: OpenInvitation
  ): Promise<MyInvitation> {
    const opening = await this.invitations.open(user.id, body.token)
    if (opening.kind === OPENING.NotFound) throw new NotFoundException('No such invitation')
    if (opening.kind === OPENING.OtherAccount) {
      throw new ForbiddenException({
        code: API_ERROR_CODE.InvitationOtherAccount,
        message: 'The invitation is for another account',
        address: opening.address
      })
    }
    return answerOf(opening.invitation)
  }

  @Post(':invitationId/accept')
  @HttpCode(200)
  async accept(@CurrentUser() user: User, @Param('invitationId') invitationId: string): Promise<AcceptedInvitation> {
    const accepted = await this.invitations.accept(user.id, idOf(invitationId))
    if (accepted === null) throw new NotFoundException('No such invitation')
    return accepted
  }

  @Post(':invitationId/decline')
  @HttpCode(200)
  async decline(
    @CurrentUser() user: User,
    @Param('invitationId') invitationId: string,
    @Body(new ZodValidationPipe(declineInvitationSchema)) body: DeclineInvitation
  ): Promise<{ deleted: true }> {
    if (!(await this.invitations.decline(user.id, idOf(invitationId), body.refuseOwner === true))) {
      throw new NotFoundException('No such invitation')
    }
    return { deleted: true }
  }
}
