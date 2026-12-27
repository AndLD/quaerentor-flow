import { createParamDecorator, type ExecutionContext, InternalServerErrorException, SetMetadata } from '@nestjs/common'
import { BOT_ACCESS, BOT_NEED, type BotHolding, type BotNeed, type BotStanding } from '../domain/bot-access.js'

const NEEDED = 'botNeeds'

/** The segment of a route's path that names a bot. */
export const BOT_PARAMETER = ':botId'

/**
 * What a route of a bot needs of the person who calls it (record 0005, amended by task 22.1): `BOT_NEED.View`, `Edit` or `Owner`, or `Library` for a route of
 * the public library, whose own use case reads a public bot for anyone. A route with `:botId` in its path that names none is refused at its first call, and a
 * test of the whole API fails for it.
 */
export const BotNeeds = (need: BotNeed): MethodDecorator & ClassDecorator => SetMetadata(NEEDED, need)

/** What a handler of a controller names, by `@BotNeeds` on the handler or else on its controller. */
export function neededOf(controller: object, handler: object): BotNeed | undefined {
  const named: unknown = Reflect.getMetadata(NEEDED, handler) ?? Reflect.getMetadata(NEEDED, controller)
  return Object.values(BOT_NEED).find((need) => need === named)
}

/** What the guard of the routes of a bot leaves on the request. */
export interface BotRequest {
  user?: { readonly id: string }
  params?: Record<string, string | undefined>
  botStanding?: BotStanding
  botActor?: string
}

/**
 * The owner of the bot a route is of, as the use cases take the owner: for a guest, the bot's owner with the guest in `by`, so that what the guest starts is the
 * owner's by their plan and keys, and the version or the run names the guest (task 22.1).
 */
export const BotHolder = createParamDecorator((_data: unknown, context: ExecutionContext): BotHolding => {
  const { botStanding: standing, botActor: actor } = context.switchToHttp().getRequest<BotRequest>()
  if (standing === undefined || actor === undefined)
    throw new InternalServerErrorException('The route has no bot access')
  return {
    id: standing.ownerId,
    language: standing.ownerLanguage,
    timeZone: standing.ownerTimeZone,
    ...(standing.access !== BOT_ACCESS.Owner && { by: actor, botAccess: standing.access })
  }
})
