import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js'
import type { ExecutionContext } from '@nestjs/common'
import { AdminsController } from '../../../src/access/interfaces/admins.controller.js'
import {
  AuditNote,
  AuditRefusal,
  type AuditedCall,
  type AuditedTarget,
  auditedOf
} from '../../../src/access/interfaces/audited.js'
import { RolesController } from '../../../src/access/interfaces/roles.controller.js'
import { AdminBotsController } from '../../../src/admin-bots/interfaces/admin-bots.controller.js'
import { AdminDataRequestsController } from '../../../src/admin-data-requests/interfaces/admin-data-requests.controller.js'
import { AdminSignUpController } from '../../../src/admin-signup/interfaces/admin-signup.controller.js'
import { AdminUsersController } from '../../../src/admin-users/interfaces/admin-users.controller.js'

const call = (rest: Partial<AuditedCall>): AuditedCall => ({
  params: {},
  body: undefined,
  answer: undefined,
  note: {},
  ...rest
})

/** What a handler of a controller says it did. */
const did = (controller: { readonly prototype: object }, handler: string, asked: Partial<AuditedCall>): unknown => {
  const audit = auditedOf((controller.prototype as Record<string, object>)[handler] as object)
  const target = audit?.of(call(asked)) as AuditedTarget | undefined
  return target === undefined ? undefined : target && { action: audit?.action, ...target }
}

describe('what the handlers of the admin area tell the audit log', () => {
  it('of the roles: the role made or changed with its permissions, and the name of a deleted one', () => {
    const role = { id: 'r', name: 'helpers', permissions: ['users.view'], builtIn: false, holders: 0 }
    for (const [handler, action] of [
      ['create', 'role.create'],
      ['update', 'role.update']
    ] as const) {
      expect(did(RolesController, handler, { answer: role })).toEqual({
        action,
        type: 'role',
        id: 'r',
        change: { name: 'helpers', permissions: ['users.view'] }
      })
    }
    expect(did(RolesController, 'delete', { params: { roleId: 'r' }, note: { name: 'helpers' } })).toEqual({
      action: 'role.delete',
      type: 'role',
      id: 'r',
      change: { name: 'helpers' }
    })
    expect(did(RolesController, 'delete', {})).toMatchObject({ id: null })
  })

  it('of the admins: the role given or taken, with its name', () => {
    const params = { userId: 'u', roleId: 'r' }
    expect(did(AdminsController, 'grant', { params, answer: { roles: [{ id: 'r', name: 'helpers' }] } })).toEqual({
      action: 'admin.grant_role',
      type: 'user',
      id: 'u',
      change: { roleId: 'r', role: 'helpers' }
    })
    expect(did(AdminsController, 'grant', { answer: { roles: [] } })).toMatchObject({ id: null })
    expect(did(AdminsController, 'revoke', { params, note: { role: 'helpers' } })).toEqual({
      action: 'admin.revoke_role',
      type: 'user',
      id: 'u',
      change: { roleId: 'r', role: 'helpers' }
    })
    expect(did(AdminsController, 'revoke', {})).toMatchObject({ id: null })
  })

  it('of a user and of the waiting list: who, and the limits set', () => {
    const params = { userId: 'u' }
    for (const [controller, handler, action] of [
      [AdminUsersController, 'block', 'user.block'],
      [AdminUsersController, 'unblock', 'user.unblock'],
      [AdminSignUpController, 'approve', 'waitlist.approve'],
      [AdminSignUpController, 'remove', 'waitlist.remove']
    ] as const) {
      expect(did(controller, handler, { params })).toEqual({ action, type: 'user', id: 'u' })
      expect(did(controller, handler, {})).toMatchObject({ id: null })
    }
    // A number of people let in keeps an entry for each, with the group they came in
    const admitted = auditedOf(
      (AdminSignUpController.prototype as unknown as Record<string, object>)['admit'] as object
    )
    expect(admitted?.action).toBe('waitlist.approve')
    expect(admitted?.of(call({ note: { group: 'g', admitted: ['u', 'v'] } }))).toEqual([
      { type: 'user', id: 'u', change: { group: 'g' } },
      { type: 'user', id: 'v', change: { group: 'g' } }
    ])
    expect(admitted?.of(call({}))).toEqual([])
    expect(did(AdminUsersController, 'limits', { params, body: { bots: 3 } })).toEqual({
      action: 'user.limits',
      type: 'user',
      id: 'u',
      change: { bots: 3 }
    })
    expect(did(AdminUsersController, 'limits', {})).toMatchObject({ id: null })
    expect(did(AdminSignUpController, 'set', { body: { cap: 5 } })).toEqual({
      action: 'signup.switches',
      type: 'signup',
      id: null,
      change: { cap: 5 }
    })
  })

  it('of a bot: its name, the run started, and a clearing only once it is queued', () => {
    const params = { botId: 'b', runId: 'n' }
    for (const [handler, action] of [
      ['pause', 'bot.pause'],
      ['resume', 'bot.resume']
    ] as const) {
      expect(did(AdminBotsController, handler, { params, answer: { name: 'News' } })).toEqual({
        action,
        type: 'bot',
        id: 'b',
        change: { name: 'News' }
      })
      expect(did(AdminBotsController, handler, { answer: { name: 'News' } })).toMatchObject({ id: null })
    }
    expect(did(AdminBotsController, 'run', { params, answer: { id: 'n' } })).toEqual({
      action: 'bot.run',
      type: 'bot',
      id: 'b',
      change: { runId: 'n' }
    })
    expect(did(AdminBotsController, 'run', { answer: { id: 'n' } })).toMatchObject({ id: null })
    expect(did(AdminBotsController, 'clear', { params, answer: { outcome: 'queued' } })).toEqual({
      action: 'run.clear',
      type: 'run',
      id: 'n',
      change: { botId: 'b' }
    })
    expect(did(AdminBotsController, 'clear', { answer: { outcome: 'queued' } })).toMatchObject({ id: null })
    // The run was only shown: nothing is cleared
    expect(did(AdminBotsController, 'clear', { params, answer: { outcome: 'shown' } })).toBeNull()
  })

  /** What a parameter decorator of the log gives the handler for a request. */
  function given(decorator: () => ParameterDecorator, request: object): (value: object) => void {
    class Handler {
      act(): void {}
    }
    decorator()(Handler.prototype, 'act', 0)
    const [{ factory }] = Object.values(
      Reflect.getMetadata(ROUTE_ARGS_METADATA, Handler, 'act') as Record<
        string,
        { factory: (data: unknown, context: ExecutionContext) => (value: object) => void }
      >
    ) as [{ factory: (data: unknown, context: ExecutionContext) => (value: object) => void }]
    return factory(undefined, { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext)
  }

  it('takes what a handler notes of its request', () => {
    const request: { auditNote?: object } = {}
    const note = given(AuditNote, request)

    note({ name: 'News' })
    note({ role: 'helpers' })

    expect(request.auditNote).toEqual({ name: 'News', role: 'helpers' })
  })

  it('takes what a handler says its refusal still kept', () => {
    const request: { auditRefused?: object } = {}

    given(AuditRefusal, request)({ type: 'bot', id: 'b', change: { refused: 'running' } })

    expect(request.auditRefused).toEqual({ type: 'bot', id: 'b', change: { refused: 'running' } })
  })

  it('of the block list: the domain as it is kept, and the domain taken off', () => {
    expect(did(AdminDataRequestsController, 'block', { body: { domain: ' https://Bad.Example/x ' } })).toEqual({
      action: 'domain.block',
      type: 'domain',
      id: 'bad.example'
    })
    expect(did(AdminDataRequestsController, 'unblock', { params: { domain: 'bad.example' } })).toEqual({
      action: 'domain.unblock',
      type: 'domain',
      id: 'bad.example'
    })
    expect(did(AdminDataRequestsController, 'unblock', {})).toEqual({
      action: 'domain.unblock',
      type: 'domain',
      id: null
    })
  })
})
