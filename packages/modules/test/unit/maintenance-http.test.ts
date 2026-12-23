import 'reflect-metadata'
import {
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  type ExecutionContext,
  Post,
  ServiceUnavailableException
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  MAINTENANCE_STATUS,
  type MaintenanceState
} from '@quaerentor/contracts'
import { jest } from '@jest/globals'
import { auditedOf } from '../../src/access/index.js'
import { MaintenanceExempt } from '../../src/nest/index.js'
import { MAINTENANCE_REFUSAL, type MaintenanceMode } from '../../src/site/application/maintenance-mode.js'
import { AdminMaintenanceController, MaintenanceController } from '../../src/site/interfaces/maintenance.controller.js'
import { MaintenanceGuard } from '../../src/site/interfaces/maintenance.guard.js'

const OFF: MaintenanceState = { status: MAINTENANCE_STATUS.Off, startsAt: null, expectedEnd: null }
const ON: MaintenanceState = {
  status: MAINTENANCE_STATUS.Active,
  startsAt: '2026-12-24T10:00:00.000Z',
  expectedEnd: null
}

@Controller('bots')
class BotsRoutes {
  @Get() read(): void {}
  @Post() change(): void {}
}

@Controller('admin/things')
class AdminRoutes {
  @Post() change(): void {}
}

@Controller('session')
@MaintenanceExempt()
class ExemptClassRoutes {
  @Post() signIn(): void {}
}

@Controller('notifications')
class ExemptHandlerRoutes {
  @Post('email-events')
  @MaintenanceExempt()
  take(): void {}
  @Post('other') other(): void {}
}

function contextOf(
  controller: new () => object,
  handler: string,
  method: string,
  type = 'http'
): { context: ExecutionContext; headers: Map<string, string> } {
  const headers = new Map<string, string>()
  const prototype = controller.prototype as Record<string, unknown>
  const context = {
    getType: () => type,
    getClass: () => controller,
    getHandler: () => prototype[handler],
    switchToHttp: () => ({
      getRequest: () => ({ method }),
      getResponse: () => ({ setHeader: (name: string, value: string) => headers.set(name, value) })
    })
  } as unknown as ExecutionContext
  return { context, headers }
}

const guardOver = (state: MaintenanceState): { guard: MaintenanceGuard; asked: jest.Mock<() => Promise<boolean>> } => {
  const asked = jest.fn(() => Promise.resolve(state.status === MAINTENANCE_STATUS.Active))
  return { guard: new MaintenanceGuard({ isActive: asked } as unknown as MaintenanceMode), asked }
}

describe('the guard of the maintenance mode (task 14.6)', () => {
  it('refuses a change with 503, `maintenance` and a retry time while it is on', async () => {
    const { guard } = guardOver(ON)
    const { context, headers } = contextOf(BotsRoutes, 'change', 'POST')

    const refusal = await guard.canActivate(context).catch((error: unknown) => error)

    expect(refusal).toBeInstanceOf(ServiceUnavailableException)
    expect((refusal as ServiceUnavailableException).getResponse()).toMatchObject({ code: API_ERROR_CODE.Maintenance })
    expect(headers.get('Retry-After')).toBe('300')
  })

  it('lets a change through while there is none', async () => {
    expect(await guardOver(OFF).guard.canActivate(contextOf(BotsRoutes, 'change', 'POST').context)).toBe(true)
  })

  it.each(['GET', 'HEAD', 'OPTIONS', 'get'])('lets %s through without asking the store', async (method) => {
    const { guard, asked } = guardOver(ON)
    expect(await guard.canActivate(contextOf(BotsRoutes, 'read', method).context)).toBe(true)
    expect(asked).not.toHaveBeenCalled()
  })

  it.each([
    ['a route of the admin area', AdminRoutes, 'change'],
    ['a controller marked exempt', ExemptClassRoutes, 'signIn'],
    ['a handler marked exempt', ExemptHandlerRoutes, 'take']
  ] as const)('lets %s through while it is on, without asking the store', async (_name, controller, handler) => {
    const { guard, asked } = guardOver(ON)
    expect(await guard.canActivate(contextOf(controller, handler, 'POST').context)).toBe(true)
    expect(asked).not.toHaveBeenCalled()
  })

  it('closes the other handler of a controller whose one handler is exempt', async () => {
    const { guard } = guardOver(ON)
    await expect(guard.canActivate(contextOf(ExemptHandlerRoutes, 'other', 'POST').context)).rejects.toBeInstanceOf(
      ServiceUnavailableException
    )
  })

  it('leaves what is not an HTTP request alone', async () => {
    const { guard, asked } = guardOver(ON)
    expect(await guard.canActivate(contextOf(BotsRoutes, 'change', 'POST', 'ws').context)).toBe(true)
    expect(asked).not.toHaveBeenCalled()
  })
})

describe('the routes of the maintenance mode (task 14.6)', () => {
  const modeOf = (answers: { start?: MaintenanceState | string; end?: MaintenanceState | string }): MaintenanceMode =>
    ({
      state: () => Promise.resolve(ON),
      start: () => Promise.resolve(answers.start ?? ON),
      end: () => Promise.resolve(answers.end ?? OFF)
    }) as unknown as MaintenanceMode

  it('tells everyone where the maintenance is', async () => {
    expect(await Promise.resolve(new MaintenanceController(modeOf({})).read())).toEqual(ON)
  })

  it('starts and ends, and answers with the state', async () => {
    const controller = new AdminMaintenanceController(modeOf({}))
    expect(await Promise.resolve(controller.start({}))).toEqual(ON)
    expect(await Promise.resolve(controller.end())).toEqual(OFF)
  })

  it('names what it records: the start with what was set, the end with nothing', () => {
    const handlerOf = (name: 'start' | 'end'): object =>
      Object.getOwnPropertyDescriptor(AdminMaintenanceController.prototype, name)?.value as object
    const call = { params: {}, body: { startsAt: null, expectedEnd: null }, answer: ON, note: {} }

    const start = auditedOf(handlerOf('start'))
    const end = auditedOf(handlerOf('end'))

    expect(start?.action).toBe(AUDIT_ACTION.MaintenanceStart)
    expect(start?.of(call)).toEqual({ type: AUDIT_TARGET.Maintenance, id: null, change: call.body })
    expect(end?.action).toBe(AUDIT_ACTION.MaintenanceEnd)
    expect(end?.of(call)).toEqual({ type: AUDIT_TARGET.Maintenance, id: null })
  })

  it('answers a time that cannot be with 400 and its code', async () => {
    const refusal = await Promise.resolve(
      new AdminMaintenanceController(modeOf({ start: MAINTENANCE_REFUSAL.Time })).start({})
    ).catch((error: unknown) => error)
    expect(refusal).toBeInstanceOf(BadRequestException)
    expect((refusal as BadRequestException).getResponse()).toMatchObject({
      code: API_ERROR_CODE.MaintenanceTimeRefused
    })
  })

  it.each([
    ['a second start', 'start', MAINTENANCE_REFUSAL.Exists, API_ERROR_CODE.MaintenanceExists],
    ['an end with none', 'end', MAINTENANCE_REFUSAL.None, API_ERROR_CODE.MaintenanceNone]
  ] as const)('answers %s with 409 and its code', async (_name, action, outcome, code) => {
    const controller = new AdminMaintenanceController(modeOf({ [action]: outcome }))
    const refusal = await Promise.resolve(action === 'start' ? controller.start({}) : controller.end()).catch(
      (error: unknown) => error
    )
    expect(refusal).toBeInstanceOf(ConflictException)
    expect((refusal as ConflictException).getResponse()).toMatchObject({ code })
  })
})
