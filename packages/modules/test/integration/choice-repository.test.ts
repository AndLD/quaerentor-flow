import { randomUUID } from 'node:crypto'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createNotificationChoices } from '../../src/notifications/notifications.module.js'
import { PrismaChoiceRepository } from '../../src/notifications/infrastructure/prisma-choice-repository.js'
import { createTestDatabase } from './support/test-database.js'

describe('what people chose to be told, in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  let choices: PrismaChoiceRepository
  const ann = randomUUID()
  const bob = randomUUID()

  beforeAll(async () => {
    const test = await createTestDatabase('choice_repository')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    choices = new PrismaChoiceRepository(database)
    for (const id of [ann, bob])
      await database.user.create({ data: { id, language: 'en', timeZone: 'Europe/Kyiv', createdAt: new Date() } })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('keeps one choice of an event and of a group by a channel, and the last wins', async () => {
    await choices.chooseEvent(ann, 'app', 'run.failed', false)
    await choices.chooseEvent(ann, 'app', 'run.failed', true)
    await choices.chooseEvent(ann, 'email', 'run.failed', false)
    await choices.chooseGroup(ann, 'app', 'account', [], false)
    await choices.chooseGroup(ann, 'app', 'account', [], true)

    const kept = await choices.choicesOf([ann])

    expect(kept).toHaveLength(3)
    expect(kept).toEqual(
      expect.arrayContaining([
        { userId: ann, channel: 'app', scope: 'event', target: 'run.failed', enabled: true },
        { userId: ann, channel: 'email', scope: 'event', target: 'run.failed', enabled: false },
        { userId: ann, channel: 'app', scope: 'group', target: 'account', enabled: true }
      ])
    )
  })

  it("forgets the events of a group by that channel alone when the group is chosen, and no other user's", async () => {
    await choices.chooseEvent(bob, 'app', 'run.failed', true)
    await choices.chooseEvent(bob, 'email', 'run.failed', true)
    await choices.chooseEvent(bob, 'app', 'account.limits_changed', true)
    await choices.chooseEvent(ann, 'app', 'bot.paused', false)

    await choices.chooseGroup(bob, 'app', 'bots_and_runs', ['run.failed', 'bot.paused'], false)

    const kept = await choices.choicesOf([bob])
    expect(kept.map(({ channel, scope, target }) => `${channel} ${scope} ${target}`).sort()).toEqual([
      'app event account.limits_changed',
      'app group bots_and_runs',
      'email event run.failed'
    ])
    expect(await choices.choicesOf([ann])).toContainEqual({
      userId: ann,
      channel: 'app',
      scope: 'event',
      target: 'bot.paused',
      enabled: false
    })
  })

  it("shows the admins' group to a user who holds a role, and to no one else", async () => {
    const admin = randomUUID()
    const role = randomUUID()
    const now = new Date()
    await database.user.create({ data: { id: admin, language: 'en', timeZone: 'Europe/Kyiv', createdAt: now } })
    await database.role.create({ data: { id: role, name: 'Watcher', permissions: ['dashboard.view'], createdAt: now } })
    await database.userRole.create({ data: { userId: admin, roleId: role, grantedAt: now } })
    const service = createNotificationChoices(database, { now: () => now })

    const groupsOf = async (userId: string): Promise<string[]> =>
      (await service.settingsOf(userId)).groups.map(({ group }) => group)

    expect(await groupsOf(admin)).toContain('admin')
    expect(await groupsOf(bob)).not.toContain('admin')
    await expect(
      service.choose(admin, { scope: 'group', group: 'admin', channel: 'email', enabled: true })
    ).resolves.toBeNull()
    await expect(service.whoWants([admin, bob], 'admin.user_joined', 'email')).resolves.toEqual([admin])
  })

  it('goes with the user at the erasure', async () => {
    await database.user.delete({ where: { id: ann } })

    await expect(choices.choicesOf([ann])).resolves.toEqual([])
    await expect(choices.choicesOf([bob])).resolves.not.toEqual([])
  })
})
