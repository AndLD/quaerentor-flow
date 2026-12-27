import { randomUUID } from 'node:crypto'
import { jest } from '@jest/globals'
import { NotFoundException } from '@nestjs/common'
import type { Provider } from '@nestjs/common'
import type { Clock, Logger } from '@quaerentor/kernel'
import { AUDIT_ACTION, AUDIT_TARGET } from '@quaerentor/contracts'
import { auditedOf } from '../../src/access/index.js'
import { ADMIN_GUESTS, AdminGuests } from '../../src/admin-bots/application/admin-guests.js'
import { AdminBotsModule } from '../../src/admin-bots/admin-bots.module.js'
import { PrismaAdminGuestStore } from '../../src/admin-bots/infrastructure/prisma-admin-guest-store.js'
import { AdminGuestsController } from '../../src/admin-bots/interfaces/admin-guests.controller.js'
import { GUEST_ROOM, GuestRoom } from '../../src/bot-invitations/application/guest-room.js'
import { PrismaInvitationStore } from '../../src/bot-invitations/infrastructure/prisma-invitation-store.js'
import { BotInvitationsModule } from '../../src/bot-invitations/bot-invitations.module.js'
import { endInvitationsToAddressOf } from '../../src/bot-invitations/infrastructure/end-invitations.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { StoredBot } from '../../src/bots/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { SharedBotNotices } from '../../src/notifications/application/shared-bot-notices.js'
import { PrismaSharedBotNoticeStore } from '../../src/notifications/infrastructure/prisma-shared-bot-notice-store.js'
import { prismaTroubleListeners } from '../../src/notifications/infrastructure/prisma-trouble-listeners.js'
import { SharedBotNoticesController } from '../../src/notifications/interfaces/shared-bot-notices.controller.js'
import type { User } from '../../src/accounts/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

// The pieces of task 22.5 that the admin's pages, the editors' switch and the notices reach through a store: the guests of a bot, the bots shared with a user,
// the bots an editor may choose for, and who is told of trouble.

const at = new Date('2026-12-27T10:00:00Z')
const ANN = '00000000-0000-4000-8000-00000000000a'
const EDDIE = '00000000-0000-4000-8000-00000000000e'
const VERA = '00000000-0000-4000-8000-000000000001'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const OTHER = '00000000-0000-4000-8000-0000000000b2'

const silent: Logger = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const bot = (id: string, name: string): StoredBot => ({
  id,
  userId: ANN,
  name,
  state: 'active',
  runnerGroup: 'default',
  version: 1,
  configuration: ownerConfiguration,
  tokens: [],
  createdAt: at,
  updatedAt: at
})

describe('sharing through the stores of the admin area, the editors and the notices (task 22.5)', () => {
  let database: Database
  let drop: () => Promise<void>

  beforeAll(async () => {
    const test = await createTestDatabase('guests_across_service')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  beforeEach(async () => {
    await database.botInvitation.deleteMany()
    await database.botGuest.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.accountDeletion.deleteMany()
    await database.user.deleteMany()
    for (const id of [ANN, EDDIE, VERA]) await createUser(database, id, at)
    await database.user.update({ where: { id: EDDIE }, data: { email: 'eddie@example.com', name: 'Eddie' } })
    await database.user.update({ where: { id: VERA }, data: { email: 'vera@example.com' } })
    const bots = new PrismaBotRepository(database)
    await bots.create(bot(BOT, 'News'), 10)
    await bots.create(bot(OTHER, 'Sport'), 10)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  const share = async (
    botId: string,
    userId: string,
    access: string,
    restsSince: Date | null = null
  ): Promise<void> => {
    await database.botGuest.create({ data: { botId, userId, access, createdAt: at, updatedAt: at, restsSince } })
  }

  describe('the admin area', () => {
    const admin = (ended: string[] = []): AdminGuests =>
      new AdminGuests(new PrismaAdminGuestStore(database), (botId, userId) => {
        ended.push(`${botId}/${userId}`)
        return Promise.resolve(userId === EDDIE)
      })

    it('lists the guests of a bot and the bots shared with a user, with whether the access rests, and nothing for what is not there', async () => {
      await share(BOT, EDDIE, 'editor')
      await share(BOT, VERA, 'viewer', at)
      await share(OTHER, EDDIE, 'viewer')
      await new PrismaBotRepository(database).delete(ANN, OTHER, at)

      // Oldest first, and by the id where they came together
      expect(await admin().guestsOf(BOT)).toEqual([
        {
          userId: VERA,
          name: null,
          email: 'vera@example.com',
          access: 'viewer',
          since: at.toISOString(),
          resting: true
        },
        {
          userId: EDDIE,
          name: 'Eddie',
          email: 'eddie@example.com',
          access: 'editor',
          since: at.toISOString(),
          resting: false
        }
      ])
      expect(await admin().sharedWith(EDDIE)).toMatchObject([
        { botId: BOT, botName: 'News', ownerId: ANN, access: 'editor', resting: false }
      ])
      for (const missing of [randomUUID(), 'not-an-id', OTHER]) expect(await admin().guestsOf(missing)).toBeNull()
      for (const missing of [randomUUID(), 'not-an-id']) expect(await admin().sharedWith(missing)).toBeNull()
    })

    it('ends an access through the service of the owner, for ids that can be ids only', async () => {
      const ended: string[] = []

      expect(await admin(ended).endAccess(BOT, EDDIE)).toBe(true)
      expect(await admin(ended).endAccess(BOT, VERA)).toBe(false)
      expect(await admin(ended).endAccess('not-an-id', EDDIE)).toBe(false)
      expect(await admin(ended).endAccess(BOT, 'not-an-id')).toBe(false)
      expect(ended).toEqual([`${BOT}/${EDDIE}`, `${BOT}/${VERA}`])
    })

    it('answers 404 for a bot, a user and a guest that are not there', async () => {
      await share(BOT, EDDIE, 'editor')
      const controller = new AdminGuestsController(admin())

      expect(await controller.guestsOf(BOT)).toMatchObject({ guests: [{ userId: EDDIE }] })
      await expect(controller.guestsOf(randomUUID())).rejects.toBeInstanceOf(NotFoundException)
      expect(await controller.sharedWith(EDDIE)).toMatchObject({ bots: [{ botId: BOT }] })
      await expect(controller.sharedWith(randomUUID())).rejects.toBeInstanceOf(NotFoundException)
      expect(await controller.end(BOT, EDDIE)).toEqual({ ended: true })
      await expect(controller.end(BOT, VERA)).rejects.toBeInstanceOf(NotFoundException)
    })

    it('records the end of an access as an entry of the audit log that names the bot and the guest, and none when they are not named', () => {
      const audit = auditedOf(Object.getOwnPropertyDescriptor(AdminGuestsController.prototype, 'end')?.value as object)

      expect(audit?.action).toBe(AUDIT_ACTION.BotGuestEnd)
      const call = { body: undefined, answer: { ended: true }, note: {} }
      expect(audit?.of({ ...call, params: { botId: BOT, userId: EDDIE } })).toEqual({
        type: AUDIT_TARGET.Bot,
        id: BOT,
        change: { userId: EDDIE }
      })
      expect(audit?.of({ ...call, params: {} })).toEqual({ type: AUDIT_TARGET.Bot, id: null, change: { userId: null } })
    })

    it('makes its service of the guests from the database and the service of the invitations', async () => {
      const providers = Reflect.getMetadata('providers', AdminBotsModule) as {
        provide: unknown
        useFactory?: (...a: unknown[]) => unknown
      }[]
      const remove = jest.fn(() => Promise.resolve(true))

      const service = providers
        .find(({ provide }) => provide === ADMIN_GUESTS)
        ?.useFactory?.(database, { remove }) as AdminGuests

      expect(await service.endAccess(BOT, EDDIE)).toBe(true)
      expect(remove).toHaveBeenCalledWith(BOT, EDDIE)
    })
  })

  describe('the editors’ switch', () => {
    const notices = (): SharedBotNotices => new SharedBotNotices(new PrismaSharedBotNoticeStore(database))

    it('lists the bots a user is an editor of and sets the wish for them alone', async () => {
      await share(BOT, EDDIE, 'editor')
      await share(OTHER, EDDIE, 'viewer')

      expect(await notices().list(EDDIE)).toEqual([{ botId: BOT, botName: 'News', trouble: false }])
      expect(await notices().set(EDDIE, BOT, true)).toEqual({ botId: BOT, botName: 'News', trouble: true })
      expect(await notices().set(EDDIE, OTHER, true)).toBeNull()
      expect(await notices().set(VERA, BOT, true)).toBeNull()
      expect(await notices().set(EDDIE, 'not-an-id', true)).toBeNull()
      expect(await notices().list(VERA)).toEqual([])
    })

    it('has nothing for an access that rests, a bot that is deleted, or an owner who is blocked', async () => {
      await share(BOT, EDDIE, 'editor', at)
      await share(OTHER, EDDIE, 'editor')
      await new PrismaBotRepository(database).delete(ANN, OTHER, at)
      expect(await notices().list(EDDIE)).toEqual([])
      await database.botGuest.updateMany({ data: { restsSince: null } })
      await database.user.update({ where: { id: ANN }, data: { access: 'blocked' } })
      expect(await notices().list(EDDIE)).toEqual([])
    })

    it('answers 404 for what is not the user’s to choose, and the list and the choice for what is', async () => {
      await share(BOT, EDDIE, 'editor')
      const controller = new SharedBotNoticesController(notices())
      const eddie = { id: EDDIE } as User

      expect(await controller.list(eddie)).toEqual({ bots: [{ botId: BOT, botName: 'News', trouble: false }] })
      expect(await controller.choose(eddie, BOT, { trouble: true })).toMatchObject({ trouble: true })
      await expect(controller.choose({ id: VERA } as User, BOT, { trouble: true })).rejects.toBeInstanceOf(
        NotFoundException
      )
    })
  })

  describe('who is told of trouble', () => {
    it('is the editors who asked, whose access holds, of a bot that is open', async () => {
      await share(BOT, EDDIE, 'editor')
      await share(BOT, VERA, 'viewer')
      await database.botGuest.updateMany({ data: { notifyTrouble: true } })
      const listeners = prismaTroubleListeners(database)

      expect(await listeners(BOT)).toEqual([EDDIE])
      await database.botGuest.updateMany({ where: { userId: EDDIE }, data: { restsSince: at } })
      expect(await listeners(BOT)).toEqual([])
      await database.botGuest.updateMany({ where: { userId: EDDIE }, data: { restsSince: null } })
      await database.accountDeletion.create({ data: { userId: ANN, requestedAt: at, eraseAt: at } })
      expect(await listeners(BOT)).toEqual([])
    })
  })

  describe('the room of a bot', () => {
    const clock: Clock = { now: () => at }
    const limitsOf = (...numbers: number[]): { limitsOf: () => Promise<never> } => {
      const queue = [...numbers]
      return { limitsOf: () => Promise.resolve({ guestsPerBot: queue.length > 1 ? queue.shift() : queue[0] } as never) }
    }

    it('applies a limit that changed while the guests were placed, once more', async () => {
      await share(BOT, EDDIE, 'viewer')
      await share(BOT, VERA, 'viewer')
      const told: string[] = []
      const notifier = { tell: (userId: string) => (told.push(userId), Promise.resolve()) } as never
      // 2 when read first, 0 when read again after the placing, then 0
      const room = new GuestRoom(new PrismaInvitationStore(database), limitsOf(2, 0, 0), notifier, clock, silent)

      expect(await room.applyTo(ANN)).toBe(2)

      expect((await database.botGuest.findMany({ where: { restsSince: { not: null } } })).length).toBe(2)
      expect(told).toHaveLength(2)
    })

    it('goes on with the other owners when one fails, and does not fail for a notice that cannot be told', async () => {
      await share(BOT, EDDIE, 'viewer')
      const failing = { limitsOf: () => Promise.reject(new Error('down')) } as never
      const logged = jest.fn()
      const log: Logger = { ...silent, error: logged }
      const broken = new GuestRoom(
        new PrismaInvitationStore(database),
        failing,
        { tell: () => Promise.resolve() } as never,
        clock,
        log
      )

      expect(await broken.applyToAll()).toBe(0)
      expect(logged).toHaveBeenCalled()

      const refusing = { tell: () => Promise.reject(new Error('no')) } as never
      const room = new GuestRoom(new PrismaInvitationStore(database), limitsOf(0), refusing, clock, log)
      expect(await room.applyToAll()).toBe(1)
    })

    it('is made by the module from the database, the limits and the notifier', () => {
      const providers = Reflect.getMetadata('providers', BotInvitationsModule) as Provider[]
      const factory = (providers as { provide: unknown; useFactory?: (...a: unknown[]) => unknown }[]).find(
        ({ provide }) => provide === GUEST_ROOM
      )?.useFactory

      expect(factory?.(database, limitsOf(1), { tell: () => Promise.resolve() }, clock, silent)).toBeInstanceOf(
        GuestRoom
      )
    })
  })

  describe('the invitations of an erased person', () => {
    it('are left alone for a user with no address, and for an address another account has', async () => {
      await database.user.update({ where: { id: ANN }, data: { email: null } })
      expect(await endInvitationsToAddressOf(database, ANN)).toBe(0)

      await database.user.update({ where: { id: VERA }, data: { email: 'Eddie@Example.com' } })
      await database.botInvitation.create({
        data: {
          id: randomUUID(),
          botId: BOT,
          invitedBy: ANN,
          email: 'eddie@example.com',
          access: 'viewer',
          createdAt: at,
          expiresAt: at
        }
      })
      expect(await endInvitationsToAddressOf(database, EDDIE)).toBe(0)
      expect(await database.botInvitation.count({ where: { email: 'eddie@example.com' } })).toBe(1)
    })
  })
})
