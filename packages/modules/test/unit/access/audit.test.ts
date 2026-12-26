import type { CallHandler, ExecutionContext } from '@nestjs/common'
import { AUDIT_ACTION, AUDIT_TARGET } from '@quaerentor/contracts'
import { firstValueFrom, of, throwError } from 'rxjs'
import { AUDIT_PAGE_SIZE, type AuditedAction, AuditLog } from '../../../src/access/application/audit-log.js'
import type { AuditRecord, AuditRepository, NewAuditEntry } from '../../../src/access/application/audit-repository.js'
import { AuditController } from '../../../src/access/interfaces/audit.controller.js'
import { Audited, auditedOf, Auditing } from '../../../src/access/interfaces/audited.js'

const now = new Date('2026-12-19T10:00:00Z')
const record = (index: number): AuditRecord => ({
  id: `id-${String(index)}`,
  at: now,
  actor: null,
  action: AUDIT_ACTION.BotRun,
  target: { type: AUDIT_TARGET.Bot, id: null, email: null },
  change: {}
})

function setUp(stored: AuditRecord[] = []): { log: AuditLog; added: NewAuditEntry[] } {
  const added: NewAuditEntry[] = []
  const log = new AuditLog(
    {
      add: (entry) => {
        added.push(entry)
        return Promise.resolve()
      },
      page: (_filter, size) => Promise.resolve(stored.slice(0, size)),
      between: (_actions, _from, _to, size) => Promise.resolve(stored.slice(0, size))
    },
    { now: () => now },
    () => 'new-id'
  )
  return { log, added }
}

describe('the audit log', () => {
  it('reads the entries of some actions between two moments, by the page size unless a size is given (I-205)', async () => {
    const { log } = setUp(Array.from({ length: AUDIT_PAGE_SIZE + 5 }, (_, index) => record(index)))

    expect(await log.between([AUDIT_ACTION.BotSourceSwitch], now, now)).toHaveLength(AUDIT_PAGE_SIZE)
    expect(await log.between([AUDIT_ACTION.BotSourceSwitch], now, now, 3)).toHaveLength(3)
  })

  it('keeps an action with the moment and no change when none is given', async () => {
    const { log, added } = setUp()
    const action: AuditedAction = {
      actorId: 'a',
      action: AUDIT_ACTION.UserBlock,
      target: { type: AUDIT_TARGET.User, id: 'u' }
    }

    await log.record(action)

    expect(added).toEqual([{ ...action, id: 'new-id', at: now, change: {} }])
  })

  it('gives a page and the place the next one begins after, none on the last one', async () => {
    const full = setUp(Array.from({ length: AUDIT_PAGE_SIZE + 1 }, (_none, index) => record(index)))
    const page = await full.log.search({})
    expect(page.entries).toHaveLength(AUDIT_PAGE_SIZE)
    expect(page.next).toEqual({ at: now, id: `id-${String(AUDIT_PAGE_SIZE - 1)}` })

    expect((await setUp([record(1)]).log.search({})).next).toBeNull()
  })

  it('is read by its controller with the moments as text', async () => {
    const controller = new AuditController(
      setUp(Array.from({ length: AUDIT_PAGE_SIZE + 1 }, (_none, index) => record(index))).log
    )

    const list = await controller.search({ after: { at: now.toISOString(), id: 'x' } })

    expect(list.entries[0]?.at).toBe(now.toISOString())
    expect(list.next?.at).toBe(now.toISOString())
    expect((await new AuditController(setUp().log).search({})).next).toBeNull()
  })
})

class Handlers {
  @Audited(AUDIT_ACTION.RunClear, ({ body }) =>
    body === 'preview' ? null : { type: AUDIT_TARGET.Run, id: 'r', change: { confirmed: true } }
  )
  clear(): void {}

  @Audited(AUDIT_ACTION.BotPause, ({ note }) => ({ type: AUDIT_TARGET.Bot, id: 'b', change: note }))
  pause(): void {}

  @Audited(AUDIT_ACTION.WaitlistApprove, ({ note }) =>
    (note['ids'] as string[]).map((id) => ({ type: AUDIT_TARGET.User, id }))
  )
  many(): void {}

  read(): void {}
}

// The decorator's metadata is on the functions of the prototype
const handlers = Handlers.prototype as unknown as Readonly<Record<'clear' | 'pause' | 'many' | 'read', () => void>>

const context = (handler: () => void, request: object): ExecutionContext =>
  ({
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => request })
  }) as unknown as ExecutionContext

const answering = (answer: unknown): CallHandler => ({ handle: () => of(answer) })

describe('the auditing of a request', () => {
  const user = { id: 'admin' }

  it('writes the action once the handler answered, and nothing when it says the call changed nothing', async () => {
    const { log, added } = setUp()
    const auditing = new Auditing(log)

    const answer = await firstValueFrom(
      auditing.intercept(context(handlers.clear, { user, params: {}, body: 'go' }), answering('done'))
    )
    await firstValueFrom(
      auditing.intercept(context(handlers.clear, { user, params: {}, body: 'preview' }), answering('shown'))
    )
    await firstValueFrom(
      auditing.intercept(context(handlers.pause, { user, params: {}, auditNote: { name: 'News' } }), answering(1))
    )

    expect(answer).toBe('done')
    expect(added.map(({ actorId, action, change }) => [actorId, action, change])).toEqual([
      ['admin', 'run.clear', { confirmed: true }],
      ['admin', 'bot.pause', { name: 'News' }]
    ])
  })

  it('writes an entry for each target of a call, and tries them all when one cannot be written', async () => {
    const { log, added } = setUp()
    const auditing = new Auditing(log)
    const call = (): Promise<unknown> =>
      firstValueFrom(
        auditing.intercept(
          context(handlers.many, { user, params: {}, auditNote: { ids: ['a', 'b', 'c'] } }),
          answering(1)
        )
      )
    await call()
    expect(added.map(({ target }) => target.id)).toEqual(['a', 'b', 'c'])

    let tried = 0
    const failing = new AuditLog(
      {
        add: () => (++tried === 1 ? Promise.reject(new Error('down')) : Promise.resolve())
      } as unknown as AuditRepository,
      { now: () => new Date() },
      () => 'id'
    )
    await expect(
      firstValueFrom(
        new Auditing(failing).intercept(
          context(handlers.many, { user, params: {}, auditNote: { ids: ['a', 'b', 'c'] } }),
          answering(1)
        )
      )
    ).rejects.toThrow('down')
    expect(tried).toBe(3)
  })

  it('writes nothing for a handler that names no action or that failed', async () => {
    const { log, added } = setUp()
    const auditing = new Auditing(log)

    await firstValueFrom(auditing.intercept(context(handlers.read, { user }), answering(1)))
    await expect(
      firstValueFrom(
        auditing.intercept(context(handlers.clear, { user }), {
          handle: () => throwError(() => new Error('refused'))
        })
      )
    ).rejects.toThrow('refused')

    expect(added).toEqual([])
    expect(auditedOf(handlers.clear)?.action).toBe('run.clear')
    expect(auditedOf(handlers.read)).toBeUndefined()
  })

  it('writes a refused call that the handler noted as having kept something, and lets the refusal through', async () => {
    const { log, added } = setUp()
    const kept = { type: AUDIT_TARGET.Bot, id: 'b', change: { refused: 'running' } }

    await expect(
      firstValueFrom(
        new Auditing(log).intercept(context(handlers.pause, { user, auditRefused: kept }), {
          handle: () => throwError(() => new Error('refused'))
        })
      )
    ).rejects.toThrow('refused')

    expect(added).toMatchObject([
      { actorId: 'admin', action: 'bot.pause', target: { type: 'bot', id: 'b' }, change: { refused: 'running' } }
    ])
  })
})
