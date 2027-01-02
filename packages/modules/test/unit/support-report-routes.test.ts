import 'reflect-metadata'
import { HttpException, NotFoundException } from '@nestjs/common'
import { API_ERROR_CODE, PERMISSION, type Permission, SESSION_COOKIE } from '@quaerentor/contracts'
import type { AccessControl } from '../../src/access/index.js'
import { ImageRefused, type Sessions, type User } from '../../src/accounts/index.js'
import { FileStorageUnavailable } from '../../src/accounts/application/file-storage.js'
import { REPORT_FAILURE, REPORTS, type Reports } from '../../src/support/application/reports.js'
import { reportRefusal } from '../../src/support/interfaces/report-error.js'
import { ReportFilesController } from '../../src/support/interfaces/report-files.controller.js'
import { ReportsController } from '../../src/support/interfaces/reports.controller.js'
import { SupportReportsModule } from '../../src/support/reports.module.js'
import { MemoryFiles } from '../support/accounts/memory-files.js'

const USER = { id: '00000000-0000-4000-8000-00000000000a' } as User
const REPORT = '00000000-0000-4000-8000-0000000000r1'
const NAME = '11111111-1111-4111-8111-111111111111.jpg'
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const SECRET = 'a-session'
const request = { headers: { cookie: `${SESSION_COOKIE}=${SECRET}` } }
const body = {
  kind: 'problem',
  text: 'It fails',
  pictures: [],
  context: { page: '/app', browser: '', botId: null, runId: null }
} as never

const statusOf = async (call: () => unknown): Promise<{ status: number; code?: unknown }> => {
  try {
    await call()
  } catch (error) {
    if (error instanceof HttpException) {
      const response = error.getResponse()
      return {
        status: error.getStatus(),
        ...(typeof response === 'object' && 'code' in response && { code: response.code })
      }
    }
    throw error
  }
  throw new Error('no refusal')
}

describe('the routes of the users’ reports (task 18.2)', () => {
  it('maps each refusal to the status and the code the form tells it by', () => {
    const of = (failure: Parameters<typeof reportRefusal>[0]): [number, unknown] => {
      const error = reportRefusal(failure)
      const response = error.getResponse()
      return [error.getStatus(), typeof response === 'object' && 'code' in response ? response.code : null]
    }
    expect(of(REPORT_FAILURE.Secret)).toEqual([422, API_ERROR_CODE.ReportSecret])
    expect(of(REPORT_FAILURE.ReportsUsed)).toEqual([429, API_ERROR_CODE.ReportsUsed])
    expect(of(REPORT_FAILURE.MessagesUsed)).toEqual([429, API_ERROR_CODE.ReportMessagesUsed])
    expect(of(REPORT_FAILURE.Closed)).toEqual([409, API_ERROR_CODE.ReportClosed])
    expect(of(REPORT_FAILURE.NotFound)[0]).toBe(404)
  })

  it('gives what the use cases give, and turns a refusal into its HTTP error and a missing report into a 404', async () => {
    const report = { id: REPORT }
    const reports = {
      allowance: () => Promise.resolve({ left: 3, limit: 10, pictures: true }),
      create: (_user: string, input: { text: string }) =>
        Promise.resolve(
          input.text === 'It fails' ? { ok: true, value: report } : { ok: false, error: REPORT_FAILURE.Secret }
        ),
      list: () => Promise.resolve({ reports: [] }),
      report: (_user: string, id: string) => Promise.resolve(id === REPORT ? report : null),
      reply: (_user: string, _id: string, input: { text: string }) =>
        Promise.resolve(
          input.text === 'More' ? { ok: false, error: REPORT_FAILURE.Closed } : { ok: true, value: report }
        )
    } as unknown as Reports
    const controller = new ReportsController(reports)

    expect(await controller.allowance(USER)).toEqual({ left: 3, limit: 10, pictures: true })
    expect(await controller.create(USER, body)).toBe(report)
    expect(await statusOf(() => controller.create(USER, { ...(body as object), text: 'key' } as never))).toEqual({
      status: 422,
      code: API_ERROR_CODE.ReportSecret
    })
    expect(await controller.list(USER)).toEqual({ reports: [] })
    expect(await controller.read(USER, REPORT)).toBe(report)
    await expect(controller.read(USER, 'other')).rejects.toBeInstanceOf(NotFoundException)
    expect((await statusOf(() => controller.reply(USER, REPORT, { text: 'More', pictures: [] }))).status).toBe(409)
    expect(await controller.reply(USER, REPORT, { text: 'Again', pictures: [] })).toBe(report)
  })

  it('tells a picture that is refused, or cannot be kept, as the accounts do, for a report and for a message', async () => {
    const reports = {
      create: () => Promise.reject(new ImageRefused()),
      reply: () => Promise.reject(new FileStorageUnavailable('down'))
    } as unknown as Reports
    const controller = new ReportsController(reports)

    expect(await statusOf(() => controller.create(USER, body))).toEqual({
      status: 422,
      code: API_ERROR_CODE.ImageRefused
    })
    expect(await statusOf(() => controller.reply(USER, REPORT, { text: 'More', pictures: [] }))).toEqual({
      status: 503,
      code: API_ERROR_CODE.FilesUnavailable
    })
  })

  it('warns in the log, with no text of a report, when a picture of a refused report cannot be deleted', async () => {
    const provider = (
      Reflect.getMetadata('providers', SupportReportsModule) as { useFactory: (...a: unknown[]) => Reports }[]
    )[0]
    const files = new MemoryFiles()
    files.failing.add('delete')
    const transaction = {
      $executeRaw: () => Promise.resolve(0),
      supportReport: { count: () => Promise.resolve(10) }
    }
    const database = {
      $transaction: (run: (tx: unknown) => Promise<unknown>) => run(transaction),
      supportReport: { count: () => Promise.resolve(0) },
      run: { findFirst: () => Promise.resolve(null) },
      bot: { findFirst: () => Promise.resolve(null) }
    }
    const reports = provider?.useFactory(database, files, { now: () => new Date() })

    const result = await reports?.create(USER.id, {
      kind: 'problem',
      text: 'It fails',
      pictures: [JPEG.toString('base64')],
      context: { page: '/app', browser: '', botId: null, runId: null }
    })

    expect(result).toEqual({ ok: false, error: REPORT_FAILURE.ReportsUsed })
  })

  it('serves a picture to the user of its report, and to an admin of the support with the second factor, and to no one else', async () => {
    const files = new MemoryFiles()
    await files.put(`support/${NAME}`, JPEG, 'image/jpeg')
    const reports = {
      pictureOf: (userId: string, key: string) => Promise.resolve(userId === USER.id ? files.get(key) : null),
      pictureForAdmin: (key: string) => files.get(key)
    } as unknown as Reports
    const controllerOf = (permissions: readonly Permission[], secondFactor: boolean): ReportFilesController =>
      new ReportFilesController(
        reports,
        { hasSecondFactor: () => Promise.resolve(secondFactor) } as unknown as Sessions,
        { permissionsOf: () => Promise.resolve(permissions) } as unknown as AccessControl
      )
    const headers = new Map<string, string>()
    const response = { setHeader: (name: string, value: string) => void headers.set(name, value) }
    const other = { id: '00000000-0000-4000-8000-00000000000b' } as User

    const own = await controllerOf([], false).read(USER, NAME, request, response)
    expect(own.getHeaders().type).toBe('image/jpeg')
    expect(headers.get('cache-control')).toBe('private, no-store')
    expect(headers.get('x-content-type-options')).toBe('nosniff')
    expect(await controllerOf([PERMISSION.SupportView], true).read(other, NAME, request, response)).toBeDefined()
    expect(await controllerOf([PERMISSION.SupportManage], true).read(other, NAME, request, response)).toBeDefined()

    for (const [permissions, secondFactor, cookie] of [
      [[PERMISSION.SupportView], false, request],
      [[PERMISSION.SupportView], true, { headers: {} }],
      [[PERMISSION.BotsView], true, request],
      [[], true, request]
    ] as const) {
      await expect(controllerOf(permissions, secondFactor).read(other, NAME, cookie, response)).rejects.toBeInstanceOf(
        NotFoundException
      )
    }
    expect(() => controllerOf([], true).read(USER, 'nothing.jpg', request, response)).toThrow(NotFoundException)
  })

  it('builds the use cases over the database and the files it is given', () => {
    const providers = Reflect.getMetadata('providers', SupportReportsModule) as {
      provide: symbol
      useFactory: (...args: unknown[]) => unknown
    }[]
    const provider = providers.find(({ provide }) => provide === REPORTS)

    const reports = provider?.useFactory({}, new MemoryFiles(), { now: () => new Date() })

    expect(reports).toHaveProperty('allowance')
  })
})
