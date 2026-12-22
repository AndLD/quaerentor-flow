import { Controller, type ExecutionContext, ForbiddenException, Get, UnauthorizedException } from '@nestjs/common'
import { PERMISSION, type Permission } from '@quaerentor/contracts'
import type { AccessControl } from '../../../src/access/application/access-control.js'
import {
  heldPermissionsFrom,
  isAdminRoute,
  Permitted,
  Requires,
  requiredOf
} from '../../../src/access/interfaces/permitted.guard.js'
import type { Sessions, SignedIn } from '../../../src/accounts/index.js'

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

@Controller(['x', 'admin'])
class Aliased {
  @Get()
  list(): void {}
}

@Controller()
class Several {
  @Get(['list', 'admin/list'])
  list(): void {}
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
  const request: { user?: { id: string }; headers: Record<string, string> } = { headers: {} }
  return {
    getType: () => type,
    getClass: () => controller,
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => request })
  } as unknown as ExecutionContext
}

function guardOf(held: readonly Permission[], signedIn = true, secondFactor = true): Permitted {
  const access = { permissionsOf: () => Promise.resolve(held) } as unknown as AccessControl
  const session = {
    canActivate: (context: ExecutionContext) => {
      if (!signedIn) return Promise.reject(new UnauthorizedException('Not signed in'))
      context.switchToHttp().getRequest<{ user?: { id: string } }>().user = { id: 'ann' }
      return Promise.resolve(true)
    }
  } as unknown as SignedIn
  const sessions = { hasSecondFactor: () => Promise.resolve(secondFactor) } as unknown as Sessions
  return new Permitted(access, session, sessions)
}

/** A handler of a controller, by its name, as Nest finds it on the prototype. */
const handler = (controller: { prototype: object }, name: string): object =>
  Object.getOwnPropertyDescriptor(controller.prototype, name)?.value as object

describe('the guard of the permissions', () => {
  it("reads a handler's permissions, else its controller's", () => {
    expect(requiredOf(AdminThings, handler(AdminThings, 'list'))).toEqual([PERMISSION.UsersView])
    expect(requiredOf(AdminThings, handler(AdminThings, 'forgotten'))).toEqual([])
    expect(requiredOf(AdminWhole, handler(AdminWhole, 'either'))).toEqual([PERMISSION.UsersView, PERMISSION.BotsView])
    expect(requiredOf(AdminWhole, handler(AdminWhole, 'byClass'))).toEqual([PERMISSION.RolesManage])
  })

  it('knows a route of the admin area by the paths of its controller and its handler', () => {
    expect(isAdminRoute(AdminThings, handler(AdminThings, 'forgotten'))).toBe(true)
    expect(isAdminRoute(AdminWhole, handler(AdminWhole, 'byClass'))).toBe(true)
    expect(isAdminRoute(Rooted, handler(Rooted, 'hidden'))).toBe(true)
    expect(isAdminRoute(Rooted, handler(Rooted, 'near'))).toBe(false)
    expect(isAdminRoute(Bots, handler(Bots, 'list'))).toBe(false)
    expect(isAdminRoute(Aliased, handler(Aliased, 'list'))).toBe(true)
    expect(isAdminRoute(Several, handler(Several, 'list'))).toBe(true)
    // A function with no path of its own, under the controller's
    expect(isAdminRoute(AdminThings, () => undefined)).toBe(true)
  })

  it('refuses a route of the admin area that names no permission, to anyone', async () => {
    for (const [controller, route] of [
      [AdminThings, handler(AdminThings, 'forgotten')],
      [Rooted, handler(Rooted, 'hidden')]
    ] as const) {
      await expect(guardOf(Object.values(PERMISSION)).canActivate(contextOf(controller, route))).rejects.toBeInstanceOf(
        ForbiddenException
      )
    }
  })

  it('lets a route outside the admin area that names none through without a session, and leaves other transports alone', async () => {
    await expect(guardOf([], false).canActivate(contextOf(Bots, handler(Bots, 'list')))).resolves.toBe(true)
    await expect(
      guardOf([], false).canActivate(contextOf(AdminThings, handler(AdminThings, 'forgotten'), 'ws'))
    ).resolves.toBe(true)
  })

  it('lets through a signed-in user who holds the permission, or any one of those named', async () => {
    await expect(
      guardOf([PERMISSION.UsersView]).canActivate(contextOf(AdminThings, handler(AdminThings, 'list')))
    ).resolves.toBe(true)
    await expect(
      guardOf([PERMISSION.BotsView]).canActivate(contextOf(AdminWhole, handler(AdminWhole, 'either')))
    ).resolves.toBe(true)
    await expect(guardOf([PERMISSION.BotsView]).canActivate(contextOf(Bots, handler(Bots, 'all')))).resolves.toBe(true)
  })

  it('closes a route that names a permission to a session that did not pass the authenticator app, however many permissions it holds', async () => {
    await expect(
      guardOf(Object.values(PERMISSION), true, false).canActivate(contextOf(AdminThings, handler(AdminThings, 'list')))
    ).rejects.toMatchObject({ response: { code: 'second_factor_required' } })
    // The permission is asked first: one without it is told so, not that it should sign in again
    await expect(
      guardOf([], true, false).canActivate(contextOf(AdminThings, handler(AdminThings, 'list')))
    ).rejects.toMatchObject({ response: { code: 'permission_missing' } })
  })

  it('keeps with the request what the admin holds, for a handler that answers by it', async () => {
    const context = contextOf(AdminThings, handler(AdminThings, 'list'))
    expect(heldPermissionsFrom(undefined, context)).toEqual([])

    await guardOf([PERMISSION.UsersView, PERMISSION.DashboardView]).canActivate(context)

    expect(heldPermissionsFrom(undefined, context)).toEqual([PERMISSION.UsersView, PERMISSION.DashboardView])
  })

  it('refuses a user who holds none of them, and asks a session first', async () => {
    await expect(
      guardOf([PERMISSION.BotsView]).canActivate(contextOf(AdminThings, handler(AdminThings, 'list')))
    ).rejects.toMatchObject({ response: { code: 'permission_missing' } })
    await expect(
      guardOf([PERMISSION.UsersView]).canActivate(contextOf(AdminWhole, handler(AdminWhole, 'byClass')))
    ).rejects.toBeInstanceOf(ForbiddenException)
    await expect(
      guardOf([PERMISSION.UsersView], false).canActivate(contextOf(AdminThings, handler(AdminThings, 'list')))
    ).rejects.toBeInstanceOf(UnauthorizedException)
  })
})
