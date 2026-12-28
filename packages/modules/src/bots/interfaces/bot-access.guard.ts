import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException
} from '@nestjs/common'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { isAdminRoute, routeSegmentsOf } from '../../access/index.js'
import { SignedIn } from '../../accounts/index.js'
import { BOT_NEED, BOT_PARAMETER, type BotRequest, neededOf } from '../../bot-access/index.js'
import { BOT_GUESTS, type BotGuests, STANDING_REFUSAL } from '../application/bot-guests.js'

/** Whether a route of the API is one of a bot: a segment of its path is `:botId`. The routes of the admin area name their permission instead. */
export function isRouteOfBot(controller: object, handler: object): boolean {
  return (
    !isAdminRoute(controller, handler) &&
    routeSegmentsOf(controller, handler).some((path) => path.includes(BOT_PARAMETER))
  )
}

/**
 * The guard of every route of a bot, set for the whole application: it reads what the signed-in user is to the bot at this request, and lets them through when
 * that meets what the route names. Who is not the owner nor a guest gets the answer of a bot that does not exist; a guest who sees the bot and may not do the
 * action is told so.
 */
@Injectable()
export class BotAccessGuard implements CanActivate {
  constructor(
    @Inject(BOT_GUESTS) private readonly guests: BotGuests,
    private readonly signedIn: SignedIn
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true
    const controller = context.getClass()
    const handler = context.getHandler()
    if (!isRouteOfBot(controller, handler)) return true
    const need = neededOf(controller, handler)
    if (need === undefined) {
      throw new InternalServerErrorException(
        `The route ${controller.name}.${handler.name} of a bot names what it needs`
      )
    }
    if (need === BOT_NEED.Library) return true
    await this.signedIn.canActivate(context)
    const request = context.switchToHttp().getRequest<BotRequest>()
    const user = request.user
    if (user === undefined) throw new NotFoundException('No such bot')
    const standing = await this.guests.standingOf(user.id, request.params?.['botId'] ?? '')
    const refusal = this.guests.judge(standing, need)
    if (refusal === STANDING_REFUSAL.NotEnough) {
      throw new ForbiddenException({
        code: API_ERROR_CODE.BotAccessMissing,
        message: 'The access to this bot does not allow it'
      })
    }
    if (standing === null || refusal !== null) throw new NotFoundException('No such bot')
    request.botStanding = standing
    request.botActor = user.id
    return true
  }
}
