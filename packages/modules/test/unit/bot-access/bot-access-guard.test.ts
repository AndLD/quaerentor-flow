import {
  Controller,
  type ExecutionContext,
  ForbiddenException,
  Get,
  InternalServerErrorException,
  NotFoundException,
  Post,
  UnauthorizedException
} from '@nestjs/common'
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js'
import { API_ERROR_CODE } from '@quaerentor/contracts'
import { routeSegmentsOf } from '../../../src/access/index.js'
import type { SignedIn } from '../../../src/accounts/index.js'
import { BOT_ACCESS, BOT_NEED, BotHolder, BotNeeds, type BotStanding, neededOf } from '../../../src/bot-access/index.js'
import { BotGuests, type BotGuestRepository } from '../../../src/bots/application/bot-guests.js'
import { BotAccessGuard, isRouteOfBot } from '../../../src/bots/interfaces/bot-access.guard.js'
import { nextVersion } from '../../../src/bots/domain/bot-version.js'

const BOT = '00000000-0000-4000-8000-0000000000b1'
const ANN = '00000000-0000-4000-8000-00000000000a'
const EDDIE = '00000000-0000-4000-8000-00000000000e'

@Controller('bots/:botId')
class OfBot {
  @Get()
  @BotNeeds(BOT_NEED.View)
  read(): void {}

  @Post('run')
  @BotNeeds(BOT_NEED.Edit)
  run(): void {}

  @Post('forgotten')
  forgotten(): void {}
}

@Controller('bots-library/bots')
@BotNeeds(BOT_NEED.Library)
class OfLibrary {
  @Get(':botId')
  read(): void {}
}

@Controller('admin/bots/:botId')
class OfAdmin {
  @Get()
  read(): void {}
}

@Controller('account')
class Elsewhere {
  @Get('keys')
  keys(): void {}
}

const handlerOf = (controller: { prototype: object }, name: string): object =>
  (controller.prototype as Record<string, object>)[name] as object

describe('the guard of the routes of a bot (task 22.1)', () => {
  const standing = (access: BotStanding['access'], ownerId = ANN): BotStanding => ({
    botId: BOT,
    access,
    ownerId,
    ownerLanguage: 'en',
    ownerTimeZone: 'Europe/London'
  })
  const guardOf = (held: Record<string, BotStanding>, signedIn = true): { guard: BotAccessGuard; asked: string[] } => {
    const asked: string[] = []
    const repository: BotGuestRepository = {
      standingOf: (userId, botId) => {
        asked.push(`${userId}:${botId}`)
        return Promise.resolve(held[userId] ?? null)
      },
      grant: () => Promise.resolve(),
      end: () => Promise.resolve(true)
    }
    const session = {
      canActivate: (context: ExecutionContext) => {
        if (!signedIn) return Promise.reject(new UnauthorizedException('Not signed in'))
        const request = context.switchToHttp().getRequest<{ user?: { id: string }; headers: { as?: string } }>()
        request.user = { id: request.headers.as ?? ANN }
        return Promise.resolve(true)
      }
    } as unknown as SignedIn
    return { guard: new BotAccessGuard(new BotGuests(repository), session), asked }
  }
  const contextOf = (
    controller: object,
    handler: object,
    as: string,
    botId = BOT,
    type = 'http'
  ): { context: ExecutionContext; request: Record<string, unknown> } => {
    const request: Record<string, unknown> = { headers: { as }, params: { botId } }
    const context = {
      getType: () => type,
      getClass: () => controller,
      getHandler: () => handler,
      switchToHttp: () => ({ getRequest: () => request })
    } as unknown as ExecutionContext
    return { context, request }
  }

  it('tells the routes of a bot from the others, and reads what each needs', () => {
    expect(isRouteOfBot(OfBot, handlerOf(OfBot, 'read'))).toBe(true)
    expect(isRouteOfBot(OfLibrary, handlerOf(OfLibrary, 'read'))).toBe(true)
    expect(isRouteOfBot(OfAdmin, handlerOf(OfAdmin, 'read'))).toBe(false)
    expect(isRouteOfBot(Elsewhere, handlerOf(Elsewhere, 'keys'))).toBe(false)
    expect(routeSegmentsOf(OfBot, handlerOf(OfBot, 'run'))).toEqual([['bots', ':botId', 'run']])
    expect(['read', 'run', 'forgotten'].map((name) => neededOf(OfBot, handlerOf(OfBot, name)))).toEqual([
      BOT_NEED.View,
      BOT_NEED.Edit,
      undefined
    ])
    expect(neededOf(OfLibrary, handlerOf(OfLibrary, 'read'))).toBe(BOT_NEED.Library)
  })

  it('lets through who has the access, and leaves the owner of the bot and the guest on the request', async () => {
    const { guard } = guardOf({ [ANN]: standing('owner'), [EDDIE]: standing('editor') })
    const { context, request } = contextOf(OfBot, handlerOf(OfBot, 'run'), EDDIE)

    expect(await guard.canActivate(context)).toBe(true)
    expect(request).toMatchObject({ botStanding: { ownerId: ANN, access: 'editor' }, botActor: EDDIE })
  })

  it('answers a guest who needs more with 403, and a person with no access with the answer of a bot that is not there', async () => {
    const { guard } = guardOf({ [ANN]: standing('owner'), [EDDIE]: standing('viewer') })

    await expect(guard.canActivate(contextOf(OfBot, handlerOf(OfBot, 'run'), EDDIE).context)).rejects.toMatchObject({
      response: { code: API_ERROR_CODE.BotAccessMissing }
    })
    await expect(guard.canActivate(contextOf(OfBot, handlerOf(OfBot, 'run'), EDDIE).context)).rejects.toBeInstanceOf(
      ForbiddenException
    )
    await expect(
      guard.canActivate(contextOf(OfBot, handlerOf(OfBot, 'read'), 'stranger').context)
    ).rejects.toBeInstanceOf(NotFoundException)
    await expect(
      guard.canActivate(contextOf(OfBot, handlerOf(OfBot, 'read'), ANN, 'not-an-id').context)
    ).rejects.toBeInstanceOf(NotFoundException)
  })

  it('refuses a route of a bot that names nothing, asks no one for a library route, and lets the others be', async () => {
    const { guard, asked } = guardOf({ [ANN]: standing('owner') })

    await expect(
      guard.canActivate(contextOf(OfBot, handlerOf(OfBot, 'forgotten'), ANN).context)
    ).rejects.toBeInstanceOf(InternalServerErrorException)
    expect(await guard.canActivate(contextOf(OfLibrary, handlerOf(OfLibrary, 'read'), 'anyone').context)).toBe(true)
    expect(await guard.canActivate(contextOf(Elsewhere, handlerOf(Elsewhere, 'keys'), 'anyone').context)).toBe(true)
    expect(await guard.canActivate(contextOf(OfBot, handlerOf(OfBot, 'read'), ANN, BOT, 'ws').context)).toBe(true)
    expect(asked).toEqual([])
  })

  it('asks the store at each request, so that an access that ended does not hold', async () => {
    const held: Record<string, BotStanding> = { [EDDIE]: standing('editor') }
    const { guard, asked } = guardOf(held)
    const read = (): Promise<boolean> => guard.canActivate(contextOf(OfBot, handlerOf(OfBot, 'read'), EDDIE).context)

    expect(await read()).toBe(true)
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete held[EDDIE]
    await expect(read()).rejects.toBeInstanceOf(NotFoundException)
    expect(asked).toEqual([`${EDDIE}:${BOT}`, `${EDDIE}:${BOT}`])
  })

  it('finds no bot for a request that carries no user or no bot id', async () => {
    const { guard } = guardOf({ [ANN]: standing('owner') })
    const bare = {
      getType: () => 'http',
      getClass: () => OfBot,
      getHandler: () => handlerOf(OfBot, 'read'),
      switchToHttp: () => ({ getRequest: () => ({ headers: {} }) })
    } as unknown as ExecutionContext
    const unsigned = new BotAccessGuard(new BotGuests({} as BotGuestRepository), {
      canActivate: () => Promise.resolve(true)
    } as unknown as SignedIn)

    await expect(unsigned.canActivate(bare)).rejects.toBeInstanceOf(NotFoundException)
    await expect(
      guard.canActivate({
        ...bare,
        switchToHttp: () => ({ getRequest: () => ({ headers: { as: ANN } }) })
      } as unknown as ExecutionContext)
    ).rejects.toBeInstanceOf(NotFoundException)
  })

  it('does not let an unsigned request through', async () => {
    const { guard } = guardOf({}, false)

    await expect(guard.canActivate(contextOf(OfBot, handlerOf(OfBot, 'read'), ANN).context)).rejects.toBeInstanceOf(
      UnauthorizedException
    )
  })
})

describe('the owner that a route of a bot gets (task 22.1)', () => {
  class Probe {
    take(@BotHolder() holder: unknown): unknown {
      return holder
    }
  }
  const factory = (): ((data: unknown, context: ExecutionContext) => unknown) => {
    const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, Probe, 'take') as Record<
      string,
      { factory: (data: unknown, context: ExecutionContext) => unknown }
    >
    return Object.values(args)[0]?.factory as (data: unknown, context: ExecutionContext) => unknown
  }
  const holderOf = (request: object): unknown =>
    factory()(undefined, { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext)
  const standing = (access: BotStanding['access']): BotStanding => ({
    botId: BOT,
    access,
    ownerId: ANN,
    ownerLanguage: 'en',
    ownerTimeZone: 'Europe/London'
  })

  it("is the bot's owner with their defaults, and names the guest only when a guest asks", () => {
    expect(holderOf({ botStanding: standing(BOT_ACCESS.Owner), botActor: ANN })).toEqual({
      id: ANN,
      language: 'en',
      timeZone: 'Europe/London'
    })
    expect(holderOf({ botStanding: standing(BOT_ACCESS.Editor), botActor: EDDIE })).toEqual({
      id: ANN,
      language: 'en',
      timeZone: 'Europe/London',
      by: EDDIE,
      botAccess: BOT_ACCESS.Editor
    })
  })

  it('is refused on a route that no guard judged', () => {
    expect(() => holderOf({})).toThrow(InternalServerErrorException)
  })

  it('counts the versions on', () => {
    expect(nextVersion(3)).toBe(4)
  })
})
