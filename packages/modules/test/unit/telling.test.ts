import type { CallHandler, ExecutionContext } from '@nestjs/common'
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { firstValueFrom, of, throwError } from 'rxjs'
import { RolesController } from '../../src/access/interfaces/roles.controller.js'
import { AdminsController } from '../../src/access/interfaces/admins.controller.js'
import { AccountDataController } from '../../src/account-data/interfaces/account-data.controller.js'
import { announceJoined } from '../../src/accounts/application/announce-joined.js'
import { AccountController } from '../../src/accounts/interfaces/account.controller.js'
import { SecurityController } from '../../src/accounts/interfaces/security.controller.js'
import { USER_ACCESS, type User } from '../../src/accounts/domain/user.js'
import { AdminUsersController } from '../../src/admin-users/interfaces/admin-users.controller.js'
import { ChangeNote, type ChangeNoter, TELL_TO, Tells, tellingOf } from '../../src/nest/index.js'
import { TellingInterceptor } from '../../src/notifications/interfaces/telling.interceptor.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

class Routes {
  @Tells(NOTIFICATION_KIND.PasswordChanged)
  own(): void {}

  @Tells(NOTIFICATION_KIND.AccountBlocked, TELL_TO.Subject)
  subject(): void {}

  @Tells(NOTIFICATION_KIND.RolesChanged, TELL_TO.Admins)
  admins(): void {}

  @Tells(NOTIFICATION_KIND.AccountUnblocked, TELL_TO.Subject, true)
  change(): void {}

  none(): void {}
}

const context = (
  handler: keyof Routes,
  params: Record<string, string> = {},
  user?: User,
  request: { changed?: boolean } = {}
): ExecutionContext =>
  ({
    getHandler: () => Object.getOwnPropertyDescriptor(Routes.prototype, handler)?.value as object,
    switchToHttp: () => ({ getRequest: () => Object.assign(request, { user, params }) })
  }) as unknown as ExecutionContext

const answering: CallHandler = { handle: () => of('answer') }

describe('the notifications of the routes', () => {
  const ann = { id: 'ann' } as User

  it('tells the signed-in user, the named user or the admins, once the route has succeeded', async () => {
    const notifier = new RecordingNotifier()
    const telling = new TellingInterceptor(notifier)
    const run = (of_: ExecutionContext): Promise<unknown> => firstValueFrom(telling.intercept(of_, answering))

    await expect(run(context('own', {}, ann))).resolves.toBe('answer')
    await run(context('subject', { userId: 'bob' }, ann))
    await run(context('admins', { userId: 'bob' }, ann))
    await run(context('admins'))
    await run(context('subject'))
    await run(context('own'))
    await run(context('none', {}, ann))

    expect(notifier.told).toEqual([
      { userId: 'ann', kind: 'security.password_changed' },
      { userId: 'bob', kind: 'account.blocked' }
    ])
    expect(notifier.admins).toEqual([
      { kind: 'admin.roles_changed', params: { userId: 'bob' } },
      { kind: 'admin.roles_changed' }
    ])
  })

  it('tells nothing of a route that may change nothing until its handler noted a change', async () => {
    const notifier = new RecordingNotifier()
    const telling = new TellingInterceptor(notifier)
    const request = {}

    await firstValueFrom(telling.intercept(context('change', { userId: 'bob' }, ann, request), answering))
    expect(notifier.told).toEqual([])

    const noted = { changed: true }
    await firstValueFrom(telling.intercept(context('change', { userId: 'bob' }, ann, noted), answering))
    expect(notifier.told).toEqual([{ userId: 'bob', kind: 'account.unblocked' }])
  })

  it('gives a handler the note of its change', () => {
    class Noted {
      handle(@ChangeNote() changed: ChangeNoter): void {
        changed()
      }
    }
    const [argument] = Object.values(
      Reflect.getMetadata(ROUTE_ARGS_METADATA, Noted, 'handle') as Record<
        string,
        { factory: (data: unknown, context: ExecutionContext) => ChangeNoter }
      >
    )
    const request: { changed?: boolean } = {}

    new Noted().handle(argument?.factory(undefined, context('change', {}, ann, request)) as ChangeNoter)

    expect(request.changed).toBe(true)
  })

  it('tells nothing of a route that failed', async () => {
    const notifier = new RecordingNotifier()
    const failing: CallHandler = { handle: () => throwError(() => new Error('refused')) }

    const told = firstValueFrom(new TellingInterceptor(notifier).intercept(context('own', {}, ann), failing))

    await expect(told).rejects.toThrow('refused')
    expect(notifier.told).toEqual([])
  })

  it('names the account’s own changes and what an admin did to an account', () => {
    const toldBy = (controller: { prototype: object }): string[] =>
      Object.getOwnPropertyNames(controller.prototype).flatMap((name) => {
        const handler = Object.getOwnPropertyDescriptor(controller.prototype, name)?.value as unknown
        const telling = typeof handler === 'function' ? tellingOf(handler) : undefined
        return telling === undefined ? [] : [`${name}: ${telling.kind} to ${telling.to}`]
      })

    expect(
      [AccountController, SecurityController, AccountDataController, AdminUsersController, AdminsController].flatMap(
        toldBy
      )
    ).toEqual([
      'confirmEmailChange: security.email_changed to self',
      'changePassword: security.password_changed to self',
      'confirmAuthenticator: security.mfa_enabled to self',
      'turnOffAuthenticator: security.mfa_disabled to self',
      'addPassword: security.password_changed to self',
      'unlinkGoogle: security.google_unlinked to self',
      'endAllSessions: security.signed_out_everywhere to self',
      'export: account.export_ready to self',
      'request: account.deletion_scheduled to self',
      'block: account.blocked to subject',
      'unblock: account.unblocked to subject',
      'applyPreset: account.limits_changed to subject',
      'limits: account.limits_changed to subject',
      'grant: admin.roles_changed to admins',
      'revoke: admin.roles_changed to admins'
    ])
    expect(toldBy(RolesController)).toEqual([])
  })

  it('tells the admins of a new account, and of a waiting one as such', async () => {
    const notifier = new RecordingNotifier()
    const joined = announceJoined(notifier)

    await joined({ id: 'ann', access: USER_ACCESS.Active } as User)
    await joined({ id: 'bob', access: USER_ACCESS.Waiting } as User)

    expect(notifier.admins).toEqual([
      { kind: 'admin.user_joined', params: { userId: 'ann' }, key: 'admin.user_joined:ann' },
      { kind: 'admin.waitlist_joined', params: { userId: 'bob' }, key: 'admin.waitlist_joined:bob' }
    ])
  })
})
