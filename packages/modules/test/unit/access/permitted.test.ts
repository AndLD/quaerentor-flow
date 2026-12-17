import { Controller, type ExecutionContext, ForbiddenException, Get, UnauthorizedException } from '@nestjs/common'
import { PERMISSION, type Permission } from '@quaerentor/contracts'
import type { AccessControl } from '../../../src/access/application/access-control.js'
import { isAdminRoute, Permitted, Requires, requiredOf } from '../../../src/access/interfaces/permitted.guard.js'
import type { SignedIn } from '../../../src/accounts/index.js'

@Controller('admin/things')
class AdminThings {
  @Get()
  @Requires(PERMISSION.UsersView)
  list(): void {}

  @Get('open')
  forgotten(): void {}
}

@Controller('admin')
@Requires(PERMISSION.RolesManage)
class AdminWhole {
  @Get('a')
  @Requires(PERMISSION.UsersView, PERMISSION.BotsView)
  either(): void {}

  @Get('b')
  byClass(): void {}
}

@Controller()
class Rooted {
  @Get('/admin/hidden')
  hidden(): void {}

  @Get('administration')
  near(): void {}
}

@Controller('bots')
class Bots {
  @Get()
  list(): void {}

  @Get('all')
  @Requires(PERMISSION.BotsView)
  all(): void {}
}

const contextOf = (controller: object, handler: object, type = 'http'): ExecutionContext => {
  const request: { user?: { id: string } } = {}
  return {
    getType: () => type,
    getClass: () => controller,
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => request })
  } as unknown as ExecutionContext
}

function guardOf(held: readonly Permission[], signedIn = true): Permitted {
  const access = { permissionsOf: () => Promise.resolve(held) } as unknown as AccessControl
  const session = {
    canActivate: (context: ExecutionContext) => {
      if (!signedIn) return Promise.reject(new UnauthorizedException('Not signed in'))
      context.switchToHttp().getRequest<{ user?: { id: string } }>().user = { id: 'ann' }
      return Promise.resolve(true)
    }
  } as unknown as SignedIn
  return new Permitted(access, session)
}

const proto = <T extends object>(type: { prototype: T }): T => type.prototype

describe('the guard of the permissions', () => {
  it("reads a handler's permissions, else its controller's", () => {
    expect(requiredOf(AdminThings, proto(AdminThings).list)).toEqual([PERMISSION.UsersView])
    expect(requiredOf(AdminThings, proto(AdminThings).forgotten)).toEqual([])
    expect(requiredOf(AdminWhole, proto(AdminWhole).either)).toEqual([PERMISSION.UsersView, PERMISSION.BotsView])
    expect(requiredOf(AdminWhole, proto(AdminWhole).byClass)).toEqual([PERMISSION.RolesManage])
  })

  it('knows a route of the admin area by the paths of its controller and its handler', () => {
    expect(isAdminRoute(AdminThings, proto(AdminThings).forgotten)).toBe(true)
    expect(isAdminRoute(AdminWhole, proto(AdminWhole).byClass)).toBe(true)
    expect(isAdminRoute(Rooted, proto(Rooted).hidden)).toBe(true)
    expect(isAdminRoute(Rooted, proto(Rooted).near)).toBe(false)
    expect(isAdminRoute(Bots, proto(Bots).list)).toBe(false)
  })

  it('refuses a route of the admin area that names no permission, to anyone', async () => {
    for (const [controller, handler] of [
      [AdminThings, proto(AdminThings).forgotten],
      [Rooted, proto(Rooted).hidden]
    ] as const) {
      await expect(
        guardOf(Object.values(PERMISSION)).canActivate(contextOf(controller, handler))
      ).rejects.toBeInstanceOf(ForbiddenException)
    }
  })

  it('lets a route outside the admin area that names none through without a session, and leaves other transports alone', async () => {
    await expect(guardOf([], false).canActivate(contextOf(Bots, proto(Bots).list))).resolves.toBe(true)
    await expect(
      guardOf([], false).canActivate(contextOf(AdminThings, proto(AdminThings).forgotten, 'ws'))
    ).resolves.toBe(true)
  })

  it('lets through a signed-in user who holds the permission, or any one of those named', async () => {
    await expect(
      guardOf([PERMISSION.UsersView]).canActivate(contextOf(AdminThings, proto(AdminThings).list))
    ).resolves.toBe(true)
    await expect(
      guardOf([PERMISSION.BotsView]).canActivate(contextOf(AdminWhole, proto(AdminWhole).either))
    ).resolves.toBe(true)
    await expect(guardOf([PERMISSION.BotsView]).canActivate(contextOf(Bots, proto(Bots).all))).resolves.toBe(true)
  })

  it('refuses a user who holds none of them, and asks a session first', async () => {
    await expect(
      guardOf([PERMISSION.BotsView]).canActivate(contextOf(AdminThings, proto(AdminThings).list))
    ).rejects.toMatchObject({ response: { code: 'permission_missing' } })
    await expect(
      guardOf([PERMISSION.UsersView]).canActivate(contextOf(AdminWhole, proto(AdminWhole).byClass))
    ).rejects.toBeInstanceOf(ForbiddenException)
    await expect(
      guardOf([PERMISSION.UsersView], false).canActivate(contextOf(AdminThings, proto(AdminThings).list))
    ).rejects.toBeInstanceOf(UnauthorizedException)
  })
})
