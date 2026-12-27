import { randomUUID } from 'node:crypto'
import { BOT_ACCESS, GUEST_ACCESS } from '../../src/bot-access/index.js'
import { BotGuests } from '../../src/bots/application/bot-guests.js'
import { PrismaBotGuestRepository } from '../../src/bots/infrastructure/prisma-bot-guest-repository.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { StoredBot } from '../../src/bots/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const at = new Date('2026-12-27T10:00:00Z')
const ANN = '00000000-0000-4000-8000-00000000000a'
const EDDIE = '00000000-0000-4000-8000-00000000000e'
const VERA = '00000000-0000-4000-8000-000000000001'
const SAM = '00000000-0000-4000-8000-000000000005'
const BOT = '00000000-0000-4000-8000-0000000000b1'

const bot: StoredBot = {
  id: BOT,
  userId: ANN,
  name: 'News',
  state: 'active',
  runnerGroup: 'default',
  version: 1,
  configuration: ownerConfiguration,
  tokens: [],
  createdAt: at,
  updatedAt: at
}

describe('the guests of a bot, in the database (task 22.1)', () => {
  let database: Database
  let drop: () => Promise<void>
  let guests: BotGuests

  beforeAll(async () => {
    const test = await createTestDatabase('bot_guests')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    guests = new BotGuests(new PrismaBotGuestRepository(database), () => at)
  })

  beforeEach(async () => {
    await database.botGuest.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.accountDeletion.deleteMany()
    await database.user.deleteMany()
    for (const id of [ANN, EDDIE, VERA, SAM]) await createUser(database, id, at)
    await database.user.update({ where: { id: ANN }, data: { language: 'en', timeZone: 'Europe/London' } })
    await new PrismaBotRepository(database).create(bot, 10)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it("tells the owner, an editor, a viewer and a stranger apart, with the owner's defaults for each", async () => {
    expect(await guests.grant(BOT, EDDIE, GUEST_ACCESS.Editor, ANN)).toBe(true)
    expect(await guests.grant(BOT, VERA, GUEST_ACCESS.Viewer, ANN)).toBe(true)

    const standings = await Promise.all([ANN, EDDIE, VERA, SAM].map((user) => guests.standingOf(user, BOT)))

    expect(standings.map((standing) => standing?.access ?? null)).toEqual([
      BOT_ACCESS.Owner,
      BOT_ACCESS.Editor,
      BOT_ACCESS.Viewer,
      null
    ])
    for (const standing of standings.slice(0, 3)) {
      expect(standing).toMatchObject({ ownerId: ANN, ownerLanguage: 'en', ownerTimeZone: 'Europe/London' })
    }
  })

  it('changes an access that is given again, keeping who first gave it and when', async () => {
    await guests.grant(BOT, EDDIE, GUEST_ACCESS.Viewer, ANN)
    await guests.grant(BOT, EDDIE, GUEST_ACCESS.Editor, ANN)

    expect(await database.botGuest.findMany()).toMatchObject([{ userId: EDDIE, access: 'editor', grantedBy: ANN }])
    expect((await guests.standingOf(EDDIE, BOT))?.access).toBe(BOT_ACCESS.Editor)
  })

  it('ends an access at once, and finds a bot that is deleted or not there for nobody', async () => {
    await guests.grant(BOT, EDDIE, GUEST_ACCESS.Editor, ANN)
    expect(await guests.end(BOT, EDDIE)).toBe(true)
    expect(await guests.standingOf(EDDIE, BOT)).toBeNull()

    await guests.grant(BOT, VERA, GUEST_ACCESS.Viewer, ANN)
    await new PrismaBotRepository(database).delete(ANN, BOT, at)
    expect(await guests.standingOf(VERA, BOT)).toBeNull()
    expect(await guests.standingOf(ANN, BOT)).toBeNull()
    expect(await guests.standingOf(ANN, randomUUID())).toBeNull()
  })

  it('goes with the guest who leaves the service, and leaves the versions that they wrote without a name', async () => {
    await guests.grant(BOT, EDDIE, GUEST_ACCESS.Editor, ANN)
    const bots = new PrismaBotRepository(database)
    await bots.saveVersion(ANN, BOT, {
      version: 1,
      configuration: { ...ownerConfiguration, description: 'By Eddie' },
      at,
      authorUserId: EDDIE
    })

    await database.user.delete({ where: { id: EDDIE } })

    expect(await database.botGuest.count()).toBe(0)
    expect(
      (await database.botVersion.findUniqueOrThrow({ where: { botId_version: { botId: BOT, version: 2 } } }))
        .authorUserId
    ).toBeNull()
  })
})
