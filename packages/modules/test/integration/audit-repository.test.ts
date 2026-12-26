import { randomUUID } from 'node:crypto'
import { AUDIT_ACTION, AUDIT_TARGET } from '@quaerentor/contracts'
import { PrismaAuditRepository } from '../../src/access/infrastructure/prisma-audit-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createTestDatabase } from './support/test-database.js'

describe('the audit log in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let entries: PrismaAuditRepository
  const at = (minute: number): Date => new Date(Date.UTC(2026, 11, 19, 10, minute))
  const owner = randomUUID()
  const ann = randomUUID()

  beforeAll(async () => {
    const test = await createTestDatabase('audit_repository')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    entries = new PrismaAuditRepository(database)
    for (const [id, email] of [
      [owner, 'Owner@Example.com'],
      [ann, 'ann_b@example.com']
    ] as const) {
      await database.user.create({ data: { id, email, language: 'en', timeZone: 'Europe/Kyiv', createdAt: at(0) } })
    }
    await entries.add({
      id: randomUUID(),
      at: at(1),
      actorId: null,
      action: AUDIT_ACTION.AdminFirstSuperAdmin,
      target: { type: AUDIT_TARGET.User, id: owner },
      change: {}
    })
    await entries.add({
      id: randomUUID(),
      at: at(2),
      actorId: owner,
      action: AUDIT_ACTION.UserBlock,
      target: { type: AUDIT_TARGET.User, id: ann },
      change: {}
    })
    await entries.add({
      id: randomUUID(),
      at: at(3),
      actorId: owner,
      action: AUDIT_ACTION.SignupSwitches,
      target: { type: AUDIT_TARGET.SignUp, id: null },
      change: { cap: 5 }
    })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  const actions = async (filter: Parameters<PrismaAuditRepository['page']>[0], size = 10): Promise<string[]> =>
    (await entries.page(filter, size)).map((entry) => entry.action)

  it('reads the newest first, with the emails of the admin and of a user acted on', async () => {
    const [switches, block, first] = await entries.page({}, 10)

    expect(switches).toMatchObject({
      actor: { id: owner, email: 'Owner@Example.com' },
      target: { type: 'signup', id: null, email: null },
      change: { cap: 5 }
    })
    expect(block?.target).toEqual({ type: 'user', id: ann, email: 'ann_b@example.com' })
    expect(first?.actor).toBeNull()
  })

  it('narrows by the action, by a part of the admin’s email or their id, and by the object', async () => {
    expect(await actions({ action: AUDIT_ACTION.UserBlock })).toEqual(['user.block'])
    expect(await actions({ admin: 'owner@' })).toEqual(['signup.switches', 'user.block'])
    expect(await actions({ admin: owner })).toHaveLength(2)
    expect(await actions({ admin: 'nobody' })).toEqual([])
    // The signs a search pattern would read are read as they are
    expect(await actions({ admin: '%' })).toEqual([])
    expect(await actions({ target: ann })).toEqual(['user.block'])
    expect(await actions({ admin: '', target: '' })).toHaveLength(3)
  })

  it('goes on after a cursor, also between two entries of one moment', async () => {
    const [newest] = await entries.page({}, 1)
    if (newest === undefined) throw new Error('the log is empty')
    expect(await actions({ after: { at: newest.at, id: newest.id } }, 1)).toEqual(['user.block'])
  })

  it('reads the entries of some actions between two moments, the oldest first, with their admins (I-205)', async () => {
    const found = await entries.between([AUDIT_ACTION.UserBlock, AUDIT_ACTION.SignupSwitches], at(2), at(3), 10)

    expect(found.map(({ action }) => action)).toEqual(['user.block', 'signup.switches'])
    expect(found[0]?.actor).toEqual({ id: owner, email: 'Owner@Example.com' })
    expect(
      (await entries.between([AUDIT_ACTION.UserBlock, AUDIT_ACTION.SignupSwitches], at(3), at(3), 10)).length
    ).toBe(1)
    expect(await entries.between([AUDIT_ACTION.UserBlock], at(3), at(9), 10)).toEqual([])
    expect(await entries.between([AUDIT_ACTION.UserBlock, AUDIT_ACTION.SignupSwitches], at(0), at(9), 1)).toHaveLength(
      1
    )
  })

  it('keeps the entries of an admin whose account is erased, found by their id', async () => {
    await database.user.delete({ where: { id: owner } })

    const found = await entries.page({ admin: owner }, 10)

    expect(found).toHaveLength(2)
    expect(found[0]?.actor).toEqual({ id: owner, email: null })
  })
})
