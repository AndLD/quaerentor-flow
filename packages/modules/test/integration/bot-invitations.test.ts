import { randomUUID } from 'node:crypto'
import { botInvitationEmailQueue, INVITATION_DAYS, INVITATIONS_PER_DAY } from '@quaerentor/contracts'
import type { Email, EmailSender, JobQueue, Logger, Notice, Notifier } from '@quaerentor/kernel'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { BOT_ACCESS, GUEST_ACCESS } from '../../src/bot-access/index.js'
import { BotInvitations, INVITE_REFUSAL } from '../../src/bot-invitations/application/bot-invitations.js'
import { endInvitationsToAddressOf } from '../../src/bot-invitations/infrastructure/end-invitations.js'
import { GuestRoom } from '../../src/bot-invitations/application/guest-room.js'
import { InvitationLinks } from '../../src/bot-invitations/application/invitation-links.js'
import { INVITATION_EMAIL_TEMPLATE, InvitationMails } from '../../src/bot-invitations/application/invitation-mails.js'
import type { StoredInvitation } from '../../src/bot-invitations/application/invitation-store.js'
import { InvitationUpkeep } from '../../src/bot-invitations/application/invitation-upkeep.js'
import { PrismaInvitationStore } from '../../src/bot-invitations/infrastructure/prisma-invitation-store.js'
import { BotGuests } from '../../src/bots/application/bot-guests.js'
import { PrismaBotGuestRepository } from '../../src/bots/infrastructure/prisma-bot-guest-repository.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import type { StoredBot } from '../../src/bots/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createEmailCounts, createEmailLog, createEmailSwitches } from '../../src/notifications/index.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const START = new Date('2026-12-27T10:00:00Z')
const DAY = 86_400_000
const ANN = '00000000-0000-4000-8000-00000000000a'
const BEA = '00000000-0000-4000-8000-0000000000b0'
const CAL = '00000000-0000-4000-8000-0000000000c0'
const WIL = '00000000-0000-4000-8000-0000000000d0'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const SITE = 'https://flow.test'

/** The accepting of the offer of a bot is tested in `bot-handover.test.ts`: these tests offer no bot. */
const NO_HANDOVER = { accept: () => Promise.reject(new Error('no bot is handed over here')) }

const silent: Logger = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

const bot: StoredBot = {
  id: BOT,
  userId: ANN,
  name: 'Evening news',
  state: 'active',
  runnerGroup: 'default',
  version: 1,
  configuration: ownerConfiguration,
  tokens: [],
  createdAt: START,
  updatedAt: START
}

describe('the invitations to a bot, in the database (task 22.3)', () => {
  let database: Database
  let drop: () => Promise<void>
  let now = START
  let emailsGoOut = true
  let store: PrismaInvitationStore
  let guests: BotGuests
  let guestLimit = 10
  let room: GuestRoom
  const limits = { limitsOf: () => Promise.resolve({ guestsPerBot: guestLimit } as never) }
  let service: BotInvitations
  let mails: InvitationMails
  let upkeep: InvitationUpkeep
  let links: InvitationLinks
  let told: { userId: string; notice: Notice }[]
  let sent: Email[]
  let queued: { queue: string; payload: unknown; options: { id: string; retry?: unknown } }[]
  const clock = { now: (): Date => now }
  const owner = { id: ANN, language: 'en', timeZone: 'Europe/London' }

  const queue = {
    send: (definition: { name: string }, payload: unknown, options: { id: string; retry?: unknown }) => {
      queued.push({ queue: definition.name, payload, options })
      return Promise.resolve()
    }
  } as unknown as JobQueue
  const notifier: Notifier = {
    tell: (userId, notice) => {
      told.push({ userId, notice })
      return Promise.resolve()
    },
    tellAdmins: () => Promise.resolve(),
    raise: () => Promise.resolve(),
    end: () => Promise.resolve(),
    tellOngoing: () => Promise.resolve(),
    settle: () => Promise.resolve()
  }
  const sender: EmailSender = {
    provider: 'ses',
    get delivers() {
      return emailsGoOut
    },
    send: (email) => {
      sent.push(email)
      return Promise.resolve({ messageId: `message-${String(sent.length)}` })
    }
  }

  /** What the owner's request leaves for the job, and the job done. */
  const invite = async (email: string, access: 'viewer' | 'editor' = 'viewer'): Promise<string> => {
    const made = await service.invite(owner, BOT, { email, access })
    if (typeof made === 'string') throw new Error(`refused: ${made}`)
    const job = queued.at(-1)
    await mails.send(botInvitationEmailQueue.parse(job?.payload))
    return made.id
  }
  const tokenOf = (id: string): string => links.tokenOf(id)

  const addUser = (
    id: string,
    email: string | null,
    extra: { language?: string; name?: string; access?: string; emailConfirmed?: boolean } = {}
  ): Promise<unknown> =>
    database.user.create({
      data: {
        id,
        email,
        name: extra.name ?? null,
        language: extra.language ?? 'uk',
        timeZone: 'Europe/Kyiv',
        access: extra.access ?? 'active',
        emailConfirmed: extra.emailConfirmed ?? true,
        createdAt: START
      }
    })

  beforeAll(async () => {
    const test = await createTestDatabase('bot_invitations')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaInvitationStore(database)
    guests = new BotGuests(new PrismaBotGuestRepository(database), clock.now)
    links = new InvitationLinks(new FakeCipher(), SITE)
    service = new BotInvitations(
      store,
      guests,
      limits,
      links,
      notifier,
      queue,
      clock,
      () => sender.delivers,
      randomUUID,
      silent,
      NO_HANDOVER
    )
    mails = new InvitationMails(
      store,
      links,
      notifier,
      sender,
      createEmailLog(database, clock),
      createEmailSwitches(database, clock),
      createEmailCounts(database, createEmailSwitches(database, clock), notifier, clock, silent, sender),
      silent
    )
    room = new GuestRoom(store, limits, notifier, clock, silent)
    upkeep = new InvitationUpkeep(store, clock, notifier, room, silent)
  })

  beforeEach(async () => {
    now = START
    guestLimit = 100
    emailsGoOut = true
    told = []
    sent = []
    queued = []
    for (const table of [
      database.botInvitation,
      database.botInvitationRefusal,
      database.botInvitationSend,
      database.botGuest,
      database.emailLog,
      database.botVersion,
      database.bot
    ]) {
      await (table as unknown as { deleteMany: () => Promise<unknown> }).deleteMany()
    }
    await database.accountDeletion.deleteMany()
    await database.user.deleteMany()
    await addUser(ANN, 'Ann@Example.com', { language: 'en', name: 'Ann' })
    await addUser(BEA, 'bea@example.com', { language: 'de', name: 'Bea' })
    await addUser(CAL, 'cal@example.com', { language: 'fr', name: 'Cal' })
    await new PrismaBotRepository(database).create(bot, 10)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  describe('the answer to the owner', () => {
    it('is the same for an address with an account and for one without, and does the same work', async () => {
      const calls: string[] = []
      const watched = new Proxy(store, {
        get: (target, name: string) => {
          const value = (target as unknown as Record<string, unknown>)[name]
          return typeof value === 'function'
            ? (...args: unknown[]) => {
                calls.push(name)
                return (value as (...inner: unknown[]) => unknown).apply(target, args)
              }
            : value
        }
      })
      const watching = new BotInvitations(
        watched,
        guests,
        limits,
        links,
        notifier,
        queue,
        clock,
        () => emailsGoOut,
        randomUUID,
        silent,
        NO_HANDOVER
      )

      const withAccount = await watching.invite(owner, BOT, { email: 'bea@example.com', access: 'editor' })
      const withAccountCalls = calls.splice(0)
      const without = await watching.invite(owner, BOT, { email: 'nobody@example.org', access: 'editor' })
      const withoutCalls = calls.splice(0)

      expect(typeof withAccount).toBe('object')
      expect(withAccountCalls).toEqual(withoutCalls)
      const shape = (made: unknown): unknown => {
        const { id, email, ...rest } = made as Record<string, unknown>
        return { id: typeof id, email: typeof email, ...rest }
      }
      expect(shape(withAccount)).toEqual(shape(without))
      // The two jobs are alike too: an id and whether the service sends emails, whoever the address is
      expect(queued.map((job) => [job.queue, Object.keys(job.payload as object).sort(), job.options.retry])).toEqual([
        ['bot-invitation-emails', ['email', 'invitationId'], expect.anything()],
        ['bot-invitation-emails', ['email', 'invitationId'], expect.anything()]
      ])
      // Nothing is told or sent by the request itself
      expect(told).toEqual([])
      expect(sent).toEqual([])
    })

    it('says the same of the emails when the service sends none, and sends nothing then', async () => {
      emailsGoOut = false

      const first = await invite('bea@example.com')
      const second = await invite('nobody@example.org')

      expect(queued.map((job) => (job.payload as { email: boolean }).email)).toEqual([false, false])
      expect(sent).toEqual([])
      await expect(service.emailGoesOut()).resolves.toBe(false)
      expect(first).not.toBe(second)
    })

    it('takes the tries of every email, and is not emailed later when the emails come on after it was made', async () => {
      emailsGoOut = false
      const id = await invite('nobody@example.org')
      emailsGoOut = true

      await mails.send({ invitationId: id, email: false })

      expect(queued[0]?.options.retry).toEqual({ attempts: 6, backoffMs: 120_000 })
      expect(sent).toEqual([])
    })

    it('refuses the address of the owner themself, and a day of invitations that is used up', async () => {
      expect(await service.invite(owner, BOT, { email: 'ann@example.com', access: 'viewer' })).toBe(
        INVITE_REFUSAL.OwnAddress
      )
      for (let sentSoFar = 0; sentSoFar < INVITATIONS_PER_DAY; sentSoFar++) {
        expect(
          typeof (await service.invite(owner, BOT, { email: `p${String(sentSoFar)}@example.org`, access: 'viewer' }))
        ).toBe('object')
      }

      expect(await service.invite(owner, BOT, { email: 'one-more@example.org', access: 'viewer' })).toBe(
        INVITE_REFUSAL.Limit
      )
      // Taking them back does not give them back, and a day later they are counted no more
      const [first] = await service.ofBot(BOT)
      await service.withdraw(BOT, first?.id ?? '')
      expect(await service.invite(owner, BOT, { email: 'one-more@example.org', access: 'viewer' })).toBe(
        INVITE_REFUSAL.Limit
      )
      now = new Date(START.getTime() + DAY + 1000)
      expect(typeof (await service.invite(owner, BOT, { email: 'one-more@example.org', access: 'viewer' }))).toBe(
        'object'
      )
    })

    it('takes the place of the first invitation to an address with the second, whose link is the only one that works', async () => {
      const first = await invite('bea@example.com', 'viewer')
      const second = await invite('Bea@Example.com', 'editor')

      expect(first).not.toBe(second)
      expect((await service.ofBot(BOT)).map(({ id, access }) => [id, access])).toEqual([[second, 'editor']])
      expect(await service.open(BEA, tokenOf(first))).toMatchObject({ kind: 'not-found' })
      expect(await service.open(BEA, tokenOf(second))).toMatchObject({ kind: 'opened' })
    })
  })

  describe("what the address's person is told and sent", () => {
    it('is a notification and an email in their language for an account, and an email in the owner’s language for none', async () => {
      await invite('bea@example.com', 'editor')
      await invite('nobody@example.org', 'viewer')

      expect(told).toHaveLength(1)
      expect(told[0]).toMatchObject({
        userId: BEA,
        notice: {
          kind: NOTIFICATION_KIND.BotInvitation,
          params: { botName: 'Evening news', owner: 'Ann', access: 'editor' }
        }
      })
      // The notice holds no link and no address
      expect(JSON.stringify(told)).not.toMatch(/https?:|@/)
      expect(sent.map(({ to }) => to)).toEqual(['bea@example.com', 'nobody@example.org'])
      expect(sent[0]?.subject).toContain('Quaerentor Flow')
      expect(sent[0]?.text).toContain('Ann lädt Sie zum Bot „Evening news“ ein, um ihn zu bearbeiten.')
      expect(sent[1]?.text).toContain('Ann invites you to the bot “Evening news” to see it.')
      expect(sent[0]?.text).toContain(`${SITE}/de/app/invitations/`)
      expect(sent[1]?.text).toContain(`${SITE}/en/app/invitations/`)
      // The email is logged without a user for an address with none
      expect(
        (await database.emailLog.findMany({ orderBy: { at: 'asc' } })).map(({ userId, template }) => [userId, template])
      ).toEqual([
        [BEA, INVITATION_EMAIL_TEMPLATE],
        [null, INVITATION_EMAIL_TEMPLATE]
      ])
    })

    it('is written in every language of the emails', async () => {
      const languages = ['uk', 'en', 'ru', 'fr', 'de', 'pl']
      for (const [index, language] of languages.entries()) {
        const id = randomUUID()
        await addUser(id, `p${String(index)}@example.org`, { language })
        await invite(`p${String(index)}@example.org`)
      }

      const texts = sent.map(({ text }) => text)
      expect(texts.map((text) => text.includes('Ann') && text.includes('Evening news'))).toEqual(
        languages.map(() => true)
      )
      expect(new Set(texts.map((text) => text.split('\n')[1])).size).toBe(languages.length)
      for (const [index, language] of languages.entries()) {
        expect(sent[index]?.text).toContain(`${SITE}/${language}/app/invitations/`)
      }
    })

    it('puts no free text of anybody in the email but the two names, and escapes them', async () => {
      await database.bot.update({ where: { id: BOT }, data: { name: '<b>"News"</b>' } })

      await invite('bea@example.com')

      expect(sent[0]?.html).toContain('&#60;b&#62;')
      expect(sent[0]?.html).not.toContain('<b>')
    })

    it('tells nothing and sends nothing to a person who refused every invitation of the owner', async () => {
      const id = await invite('bea@example.com')
      expect(await service.decline(BEA, id, true)).toBe(true)
      told = []
      sent = []

      await invite('bea@example.com')

      expect(told).toEqual([])
      expect(sent).toEqual([])
      // The owner sees it wait like any other, and the person sees nothing of it
      expect(await service.ofBot(BOT)).toHaveLength(1)
      expect(await service.mine(BEA)).toEqual([])
    })

    it('does not announce an invitation that ended, or one of a bot that is gone', async () => {
      const id = await invite('bea@example.com')
      told = []
      sent = []
      await service.withdraw(BOT, id)

      await mails.send({ invitationId: id, email: true })

      expect(told).toEqual([])
      expect(sent).toEqual([])
    })
  })

  describe('the answer of the invited person', () => {
    it('is accepted only by the confirmed, active account with the address, and gives the access', async () => {
      const id = await invite('bea@example.com', 'editor')
      const token = tokenOf(id)

      // Another account, even with the link, is told which address to use, masked, and cannot accept
      expect(await service.open(CAL, token)).toEqual({ kind: 'other-account', address: 'b***@e***.com' })
      expect(await service.accept(CAL, id)).toBeNull()
      expect(await service.decline(CAL, id, false)).toBe(false)
      // The owner themself cannot take the other's place
      expect(await service.accept(ANN, id)).toBeNull()
      expect(await guests.standingOf(CAL, BOT)).toBeNull()

      expect(await service.mine(BEA)).toMatchObject([{ id, botName: 'Evening news', access: 'editor' }])
      expect(await service.accept(BEA, id)).toEqual({ botId: BOT, access: 'editor' })

      expect((await guests.standingOf(BEA, BOT))?.access).toBe(BOT_ACCESS.Editor)
      expect(await database.botInvitation.count()).toBe(0)
      // The link works once
      expect(await service.accept(BEA, id)).toBeNull()
      expect(await service.open(BEA, token)).toEqual({ kind: 'not-found' })
      expect(told.at(-1)).toMatchObject({
        userId: ANN,
        notice: { kind: NOTIFICATION_KIND.BotInvitationAnswered, params: { answer: 'accepted', who: 'Bea' } }
      })
    })

    it('is not accepted by an account whose address is not confirmed, or one that waits, or is blocked', async () => {
      const id = await invite('bea@example.com')

      for (const change of [{ emailConfirmed: false }, { access: 'waiting' }, { access: 'blocked' }]) {
        await database.user.update({ where: { id: BEA }, data: change })
        expect(await service.accept(BEA, id)).toBeNull()
        expect(await service.mine(BEA)).toEqual([])
        await database.user.update({ where: { id: BEA }, data: { emailConfirmed: true, access: 'active' } })
      }
      expect(await service.accept(BEA, id)).not.toBeNull()
    })

    it('is a link that holds nobody in by itself, whoever has it, and that nothing but the service can make', async () => {
      const id = await invite('bea@example.com')
      const forged = `${id}.${new FakeCipher().encrypt('invitation', { table: 'bot_invitations', rowId: randomUUID(), field: 'link' })}`

      expect(await service.open(BEA, forged)).toEqual({ kind: 'not-found' })
      expect(await service.open(BEA, 'not a link')).toEqual({ kind: 'not-found' })
      expect(await service.open(BEA, `${id}.`)).toEqual({ kind: 'not-found' })
      expect(await guests.standingOf(CAL, BOT)).toBeNull()
    })

    it('keeps the link of the email alive when the owner copies another, and both end with the invitation', async () => {
      const id = await invite('bea@example.com')
      const emailed = /app\/invitations\/(\S+)/.exec(sent[0]?.text ?? '')?.[1]?.replaceAll('~', '.') ?? ''

      const copy = await service.linkOf(BOT, id, 'en')
      const copied = decodeURIComponent(/app\/invitations\/(\S+)$/.exec(copy ?? '')?.[1] ?? '').replaceAll('~', '.')

      expect(copy).toContain(`${SITE}/en/app/invitations/`)
      expect(await service.open(BEA, decodeURIComponent(emailed))).toMatchObject({ kind: 'opened' })
      expect(await service.open(BEA, copied)).toMatchObject({ kind: 'opened' })
      await service.withdraw(BOT, id)
      expect(await service.open(BEA, decodeURIComponent(emailed))).toEqual({ kind: 'not-found' })
      expect(await service.open(BEA, copied)).toEqual({ kind: 'not-found' })
      // Nor is a link made for an invitation of another bot
      expect(await service.linkOf(randomUUID(), id, 'en')).toBeNull()
    })

    it('stores no link, and erases the address with the invitation', async () => {
      const id = await invite('nobody@example.org')

      expect(JSON.stringify(await database.botInvitation.findMany())).not.toContain('app/invitations')
      expect(JSON.stringify(await database.botInvitation.findMany())).not.toContain(tokenOf(id))
      await service.withdraw(BOT, id)

      expect(await database.botInvitation.count()).toBe(0)
      expect(await database.$queryRaw`select 1 from bot_invitations where email like '%nobody%'`).toEqual([])
    })

    it('declines, tells the owner that it was declined, and may refuse the owner for good', async () => {
      const id = await invite('bea@example.com')

      expect(await service.decline(BEA, id, true)).toBe(true)

      expect(told.at(-1)).toMatchObject({
        userId: ANN,
        notice: { kind: NOTIFICATION_KIND.BotInvitationAnswered, params: { answer: 'declined' } }
      })
      expect(await database.botInvitation.count()).toBe(0)
      expect(await database.botInvitationRefusal.findMany()).toMatchObject([{ userId: BEA, ownerId: ANN }])
      // Another owner is not refused
      expect(await service.mine(BEA)).toEqual([])
    })

    it('is not offered for a bot that was deleted, or whose owner is blocked or leaving', async () => {
      const id = await invite('bea@example.com')

      await database.user.update({ where: { id: ANN }, data: { access: 'blocked' } })
      expect(await service.mine(BEA)).toEqual([])
      expect(await service.accept(BEA, id)).toBeNull()
      await database.user.update({ where: { id: ANN }, data: { access: 'active' } })
      await new PrismaBotRepository(database).delete(ANN, BOT, START)

      expect(await service.mine(BEA)).toEqual([])
      expect(await service.accept(BEA, id)).toBeNull()
    })

    it('changes the access of a guest who already has one, instead of making a second', async () => {
      await guests.grant(BOT, BEA, GUEST_ACCESS.Viewer, ANN)
      const id = await invite('bea@example.com', 'editor')

      expect(await service.accept(BEA, id)).toEqual({ botId: BOT, access: 'editor' })

      expect(await database.botGuest.findMany()).toMatchObject([{ userId: BEA, access: 'editor' }])
    })
  })

  describe('the time of an invitation', () => {
    it('ends after the days it waits, and the upkeep erases it', async () => {
      const id = await invite('bea@example.com')
      now = new Date(START.getTime() + INVITATION_DAYS * DAY - 1000)
      expect(await service.mine(BEA)).toHaveLength(1)

      now = new Date(START.getTime() + INVITATION_DAYS * DAY + 1000)

      expect(await service.mine(BEA)).toEqual([])
      expect(await service.accept(BEA, id)).toBeNull()
      expect(await service.ofBot(BOT)).toEqual([])
      expect(await database.botInvitation.count()).toBe(1)
      await upkeep.run()
      expect(await database.botInvitation.count()).toBe(0)
    })

    it('does not count the time that its person waits on the waiting list, and runs again when they are let in', async () => {
      await addUser(WIL, 'wil@example.com', { access: 'waiting' })
      const id = await invite('wil@example.com')
      now = new Date(START.getTime() + 2 * DAY)
      await upkeep.run()
      expect((await database.botInvitation.findUniqueOrThrow({ where: { id } })).pausedAt).toEqual(now)

      // A month on the waiting list: the invitation is there, and ends not
      now = new Date(START.getTime() + 32 * DAY)
      await upkeep.run()
      expect(await database.botInvitation.count()).toBe(1)

      // Let in: thirty days were held, so the twelve that were left come back
      await database.user.update({ where: { id: WIL }, data: { access: 'active' } })
      await upkeep.run()
      const kept = await database.botInvitation.findUniqueOrThrow({ where: { id } })
      expect(kept.pausedAt).toBeNull()
      expect(kept.expiresAt).toEqual(new Date(START.getTime() + (INVITATION_DAYS + 30) * DAY))
      expect(await service.mine(WIL)).toHaveLength(1)
      now = new Date(kept.expiresAt.getTime() + 1000)
      await upkeep.run()
      expect(await database.botInvitation.count()).toBe(0)
    })

    it('lets a person who is let in before the upkeep has seen it accept, with the time held not counted', async () => {
      await addUser(WIL, 'wil@example.com', { access: 'waiting' })
      const id = await invite('wil@example.com')
      now = new Date(START.getTime() + DAY)
      await upkeep.run()
      now = new Date(START.getTime() + 20 * DAY)
      await database.user.update({ where: { id: WIL }, data: { access: 'active' } })

      expect(await service.accept(WIL, id)).toEqual({ botId: BOT, access: 'viewer' })
    })

    it('ends an invitation held for ninety days all the same, and the invitations of a deleted bot', async () => {
      await addUser(WIL, 'wil@example.com', { access: 'waiting' })
      await invite('wil@example.com')
      await upkeep.run()
      await invite('someone@example.org')

      now = new Date(START.getTime() + (INVITATION_DAYS + 91) * DAY)
      await upkeep.run()
      expect(await database.botInvitation.count()).toBe(0)

      await invite('again@example.org')
      await new PrismaBotRepository(database).delete(ANN, BOT, now)
      await upkeep.run()
      expect(await database.botInvitation.count()).toBe(0)
    })

    it('forgets the counts of the sends after two days', async () => {
      await invite('bea@example.com')
      now = new Date(START.getTime() + 3 * DAY)

      await upkeep.run()

      expect(await database.botInvitationSend.count()).toBe(0)
    })
  })

  describe('what the owner may see of the clock', () => {
    it('is the days from the day the invitation was made, whether the address waits on the waiting list or not', async () => {
      await addUser(WIL, 'wil@example.com', { access: 'waiting' })
      const waiting = await invite('wil@example.com')
      const nobody = await invite('nobody@example.org')
      await upkeep.run()
      now = new Date(START.getTime() + (INVITATION_DAYS + 1) * DAY)

      // The same for both: gone from the list, the link and the withdrawal, though the waiting one is still kept for its person
      expect(await service.ofBot(BOT)).toEqual([])
      expect(await service.linkOf(BOT, waiting, 'en')).toBeNull()
      expect(await service.linkOf(BOT, nobody, 'en')).toBeNull()
      expect(await service.withdraw(BOT, waiting)).toBe(false)
      expect(await service.withdraw(BOT, nobody)).toBe(false)
      expect(await database.botInvitation.count()).toBe(2)
      await upkeep.run()
      expect(await database.botInvitation.count()).toBe(1)
    })

    it('is not held for a person who joins the waiting list after the days ran out, nor while an active account has the address', async () => {
      const late = await invite('wil@example.com')
      now = new Date(START.getTime() + (INVITATION_DAYS + 1) * DAY)
      await addUser(WIL, 'wil@example.com', { access: 'waiting' })
      await upkeep.run()
      expect(await database.botInvitation.count({ where: { id: late } })).toBe(0)

      now = START
      await database.user.update({ where: { id: WIL }, data: { email: 'both@example.com' } })
      await addUser(randomUUID(), 'both@example.com', {})
      await database.user.update({ where: { id: WIL }, data: { access: 'waiting' } })
      await invite('both@example.com')
      await upkeep.run()
      expect((await database.botInvitation.findFirstOrThrow()).pausedAt).toBeNull()
    })
  })

  describe('the address that an invitation is for', () => {
    it('is matched whole: an underscore is no wildcard, and the case does not matter', async () => {
      await addUser(WIL, 'john.doe@example.com', {})
      await addUser(randomUUID(), 'John_Doe@Example.com', { language: 'pl' })
      const id = await invite('john_doe@example.com')

      expect(told.map(({ userId }) => userId)).not.toContain(WIL)
      expect(sent[0]?.text).toContain('/pl/app/invitations/')
      expect(await service.mine(WIL)).toEqual([])
      expect(await service.accept(WIL, id)).toBeNull()
    })
  })

  describe('the parallel requests of one owner', () => {
    it('cannot pass the day’s limit together, and a double click on one address leaves one invitation', async () => {
      const made = await Promise.all(
        Array.from({ length: INVITATIONS_PER_DAY + 10 }, (_, number) =>
          service.invite(owner, BOT, { email: `p${String(number)}@example.org`, access: 'viewer' })
        )
      )

      expect(made.filter((one) => typeof one === 'object')).toHaveLength(INVITATIONS_PER_DAY)
      expect(made.filter((one) => one === INVITE_REFUSAL.Limit)).toHaveLength(10)
      await database.botInvitation.deleteMany()
      await database.botInvitationSend.deleteMany()
      await Promise.all(
        [1, 2, 3].map(() => service.invite(owner, BOT, { email: 'twice@example.org', access: 'viewer' }))
      )
      expect(await database.botInvitation.count()).toBe(1)
    })
  })

  describe('the email', () => {
    it('carries no address of a page, whatever the names of the owner and the bot hold', async () => {
      await database.bot.update({
        where: { id: BOT },
        data: { name: 'Prize https://evil.example/win now\nwww.evil.example' }
      })
      await database.user.update({ where: { id: ANN }, data: { name: 'Mail evil.example/x' } })

      await invite('nobody@example.org')

      expect(sent[0]?.text).not.toContain('evil')
      expect(sent[0]?.html).not.toContain('evil')
    })
  })

  describe('the edges of the answers', () => {
    const racing = (override: Record<string, unknown>): BotInvitations =>
      new BotInvitations(
        new Proxy(store, { get: (target, name: string) => override[name] ?? (target as never)[name] }),
        guests,
        limits,
        links,
        notifier,
        queue,
        clock,
        () => emailsGoOut,
        randomUUID,
        silent,
        NO_HANDOVER
      )

    it('opens nothing for an account that is not there, or for an owner whom the person refused', async () => {
      const id = await invite('bea@example.com')
      expect(await service.open(randomUUID(), tokenOf(id))).toEqual({ kind: 'not-found' })
      expect(await service.decline(BEA, id, false)).toBe(true)
      expect(await database.botInvitationRefusal.count()).toBe(0)

      const again = await invite('bea@example.com')
      await store.refuseOwner(BEA, ANN, START)

      expect(await service.open(BEA, tokenOf(again))).toEqual({ kind: 'not-found' })
      expect(await service.accept(BEA, again)).toBeNull()
    })

    it('loses nothing when an answer is raced by another: the one who is late is told that it is not found', async () => {
      const id = await invite('bea@example.com')

      expect(await racing({ accept: () => Promise.resolve('ended') }).accept(BEA, id)).toBeNull()
      expect(await racing({ remove: () => Promise.resolve(false) }).decline(BEA, id, true)).toBe(false)
      expect(await database.botInvitationRefusal.count()).toBe(0)
      const [waiting] = await store.ofBot(BOT, START)
      expect(
        await store.accept({ ...(waiting as StoredInvitation), access: 'viewer', id: randomUUID() }, BEA, START, 10)
      ).toBe('ended')
      await guests.grant(BOT, CAL, GUEST_ACCESS.Viewer, ANN)
      expect(await racing({ setGuestAccess: () => Promise.resolve(false) }).changeAccess(BOT, CAL, 'editor')).toBe(
        false
      )
      expect(await service.changeAccess(BOT, CAL, 'viewer')).toBe(true)
      expect(told).toHaveLength(1)
    })

    it('names a guest who has neither a name nor an address by a question mark, and tells nobody of a bot that is gone', async () => {
      const nameless = randomUUID()
      await addUser(nameless, null, {})
      await guests.grant(BOT, nameless, GUEST_ACCESS.Viewer, ANN)
      expect((await service.guestsOf(BOT)).map(({ label }) => label)).toEqual(['?'])
      await guests.grant(BOT, BEA, GUEST_ACCESS.Viewer, ANN)
      await database.bot.update({ where: { id: BOT }, data: { deletedAt: START } })
      told = []

      expect(await service.remove(BOT, nameless)).toBe(true)
      expect(await service.leave(BOT, BEA)).toBe(true)

      expect(told).toEqual([])
    })
  })

  describe('the guests of a bot', () => {
    it('are named by their name or a masked address, changed and ended by the owner, and each is told', async () => {
      await addUser(WIL, 'wil@example.com', {})
      await guests.grant(BOT, BEA, GUEST_ACCESS.Viewer, ANN)
      await guests.grant(BOT, WIL, GUEST_ACCESS.Editor, ANN)

      expect((await service.guestsOf(BOT)).map(({ label, access }) => [label, access])).toEqual([
        ['Bea', 'viewer'],
        ['w***@e***.com', 'editor']
      ])
      expect(await service.changeAccess(BOT, BEA, 'editor')).toBe(true)
      expect((await guests.standingOf(BEA, BOT))?.access).toBe(BOT_ACCESS.Editor)
      expect(await service.remove(BOT, BEA)).toBe(true)
      expect(await guests.standingOf(BEA, BOT)).toBeNull()

      expect(told.map(({ userId, notice }) => [userId, notice.kind, notice.params?.['change']])).toEqual([
        [BEA, NOTIFICATION_KIND.BotAccessChanged, 'editor'],
        [BEA, NOTIFICATION_KIND.BotAccessChanged, 'ended']
      ])
      // Whoever is no guest is found by nobody
      expect(await service.changeAccess(BOT, CAL, 'editor')).toBe(false)
      expect(await service.remove(BOT, CAL)).toBe(false)
    })

    it('leave by themselves, and the owner is told', async () => {
      await guests.grant(BOT, BEA, GUEST_ACCESS.Editor, ANN)

      expect(await service.leave(BOT, BEA)).toBe(true)
      expect(await service.leave(BOT, BEA)).toBe(false)
      expect(await service.leave(BOT, ANN)).toBe(false)

      expect(await guests.standingOf(BEA, BOT)).toBeNull()
      expect(told).toMatchObject([
        { userId: ANN, notice: { kind: NOTIFICATION_KIND.BotAccessChanged, params: { change: 'left', who: 'Bea' } } }
      ])
    })
  })

  describe('the people of a bot by plan (task 22.5)', () => {
    it('counts the guests and the invitations that wait together, an address once, and one that ran out not at all', async () => {
      guestLimit = 2
      await guests.grant(BOT, BEA, GUEST_ACCESS.Viewer, ANN)
      await invite('wait@example.org')
      expect(await service.invite(owner, BOT, { email: 'more@example.org', access: 'viewer' })).toBe(
        INVITE_REFUSAL.NoRoom
      )
      expect(await database.botInvitation.count()).toBe(1)
      // The same address again takes the place of its invitation, and is no second person
      expect(typeof (await service.invite(owner, BOT, { email: 'wait@example.org', access: 'editor' }))).toBe('object')
      expect(await database.botInvitation.count()).toBe(1)
      // An invitation taken back makes room, and so do the days that ran out
      const [waiting] = await service.ofBot(BOT)
      expect(await service.withdraw(BOT, waiting?.id ?? '')).toBe(true)
      expect(typeof (await service.invite(owner, BOT, { email: 'one@example.org', access: 'viewer' }))).toBe('object')
      now = new Date(START.getTime() + (INVITATION_DAYS + 1) * DAY)
      expect(typeof (await service.invite(owner, BOT, { email: 'two@example.org', access: 'viewer' }))).toBe('object')
    })

    it('refuses the same way for an address with an account and one without, and counts no refusal among the day’s sends', async () => {
      guestLimit = 0
      const before = await database.botInvitationSend.count()

      expect(await service.invite(owner, BOT, { email: 'bea@example.com', access: 'viewer' })).toBe(
        INVITE_REFUSAL.NoRoom
      )
      expect(await service.invite(owner, BOT, { email: 'nobody@example.org', access: 'viewer' })).toBe(
        INVITE_REFUSAL.NoRoom
      )

      expect(await database.botInvitationSend.count()).toBe(before)
      expect(queued).toEqual([])
    })

    it('holds at the accept too: the person is refused, the owner is told nothing, and the invitation waits', async () => {
      guestLimit = 2
      const bea = await invite('bea@example.com')
      const cal = await invite('cal@example.com')
      guestLimit = 1
      told = []

      expect(await service.accept(BEA, bea)).toEqual({ botId: BOT, access: 'viewer' })
      expect(await service.accept(CAL, cal)).toBe('no-room')

      // Nothing of the second answer reaches the owner, which would show that the address has an account
      expect(told.map(({ userId, notice }) => [userId, notice.kind])).toEqual([
        [ANN, NOTIFICATION_KIND.BotInvitationAnswered]
      ])
      expect(await database.botInvitation.count()).toBe(1)
      expect(await database.botGuest.count()).toBe(1)
      // When the first leaves there is room again
      expect(await service.leave(BOT, BEA)).toBe(true)
      expect(await service.accept(CAL, cal)).toEqual({ botId: BOT, access: 'viewer' })
    })

    it('lets two people accept at once only as far as the limit goes', async () => {
      guestLimit = 3
      const ids = [await invite('bea@example.com'), await invite('cal@example.com')]
      await addUser(WIL, 'wil@example.com', {})
      ids.push(await invite('wil@example.com'))
      guestLimit = 1

      const answers = await Promise.all([service.accept(BEA, ids[0] ?? ''), service.accept(CAL, ids[1] ?? '')])

      expect(answers.filter((answer) => typeof answer === 'object')).toHaveLength(1)
      expect(await database.botGuest.count()).toBe(1)
    })
  })

  describe('a smaller plan, and back (task 22.5)', () => {
    it('lets the guests above the limit rest, oldest first kept, tells them, and gives the access back with the plan', async () => {
      guestLimit = 2
      await guests.grant(BOT, BEA, GUEST_ACCESS.Viewer, ANN)
      now = new Date(START.getTime() + DAY)
      await guests.grant(BOT, CAL, GUEST_ACCESS.Editor, ANN)
      told = []

      guestLimit = 1
      expect(await room.applyTo(ANN)).toBe(1)

      expect((await guests.standingOf(BEA, BOT))?.access).toBe('viewer')
      expect(await guests.standingOf(CAL, BOT)).toBeNull()
      expect((await service.guestsOf(BOT)).map(({ userId, restsSince }) => [userId, restsSince !== null])).toEqual([
        [BEA, false],
        [CAL, true]
      ])
      expect(told).toMatchObject([
        { userId: CAL, notice: { kind: NOTIFICATION_KIND.BotAccessChanged, params: { change: 'resting', botId: BOT } } }
      ])
      // The same limit again changes and tells nothing
      expect(await room.applyTo(ANN)).toBe(0)
      expect(told).toHaveLength(1)

      guestLimit = 2
      expect(await room.applyTo(ANN)).toBe(1)
      expect((await guests.standingOf(CAL, BOT))?.access).toBe('editor')
      expect(told.at(-1)).toMatchObject({
        userId: CAL,
        notice: { kind: NOTIFICATION_KIND.BotAccessChanged, params: { change: 'restored' } }
      })
    })

    it('is done for every owner by the hourly upkeep, and a guest who left makes room for the one who rests', async () => {
      guestLimit = 2
      await guests.grant(BOT, BEA, GUEST_ACCESS.Viewer, ANN)
      now = new Date(START.getTime() + DAY)
      await guests.grant(BOT, CAL, GUEST_ACCESS.Viewer, ANN)
      guestLimit = 1

      await upkeep.run()
      expect(await guests.standingOf(CAL, BOT)).toBeNull()

      expect(await service.leave(BOT, BEA)).toBe(true)
      await upkeep.run()
      expect((await guests.standingOf(CAL, BOT))?.access).toBe('viewer')
    })

    it('puts no bot of another owner, and no deleted bot, under the limit of this one', async () => {
      guestLimit = 1
      await guests.grant(BOT, BEA, GUEST_ACCESS.Viewer, ANN)
      await database.botGuest.create({
        data: { botId: BOT, userId: CAL, access: 'viewer', createdAt: START, updatedAt: START, restsSince: START }
      })

      expect(await room.applyTo(BEA)).toBe(0)
      expect(await room.applyTo(ANN)).toBe(0)
      expect(
        (await database.botGuest.findUniqueOrThrow({ where: { botId_userId: { botId: BOT, userId: CAL } } })).restsSince
      ).not.toBeNull()
    })
  })

  describe('the end of an invitation by its days (task 22.5)', () => {
    it('is told to the owner once, the same day for every address, and the address is only masked in it', async () => {
      await addUser(WIL, 'wil@example.com', { access: 'waiting' })
      await invite('wil@example.com')
      await invite('nobody@example.org')
      await upkeep.run()
      told = []

      now = new Date(START.getTime() + INVITATION_DAYS * DAY + 1000)
      await upkeep.run()
      await upkeep.run()

      expect(told.map(({ userId, notice }) => [userId, notice.kind, notice.params?.['answer']])).toEqual([
        [ANN, NOTIFICATION_KIND.BotInvitationAnswered, 'expired'],
        [ANN, NOTIFICATION_KIND.BotInvitationAnswered, 'expired']
      ])
      const who = told.map(({ notice }) => notice.params?.['who']).sort()
      expect(who).toEqual(['n***@e***.org', 'w***@e***.com'])
      // The invitation of the person who waits is still held, and the owner has been told all the same
      expect(await database.botInvitation.count()).toBe(1)
    })

    it('tells nothing of an invitation that was answered, taken back, or of a bot that is gone', async () => {
      const answered = await invite('bea@example.com')
      const taken = await invite('cal@example.com')
      await service.accept(BEA, answered)
      await service.withdraw(BOT, taken)
      await invite('gone@example.org')
      await new PrismaBotRepository(database).delete(ANN, BOT, now)
      told = []

      now = new Date(START.getTime() + INVITATION_DAYS * DAY + 1000)
      await upkeep.run()

      expect(told).toEqual([])
    })
  })

  describe('the erasure of an invited person (task 22.5)', () => {
    it('erases the address of the invitations to it but lets them live to their end, unless another account has the address', async () => {
      const id = await invite('bea@example.com')
      await invite('cal@example.com')

      expect(await endInvitationsToAddressOf(database, BEA)).toBe(1)

      expect(
        (await database.botInvitation.findMany({ select: { email: true }, orderBy: { email: 'asc' } })).map(
          ({ email }) => email
        )
      ).toEqual(['cal@example.com', `erased-${id}@invalid`])
      // The owner still sees both for their days, and nobody can accept the erased one
      expect(await service.ofBot(BOT)).toHaveLength(2)
      expect(await service.accept(BEA, id)).toBeNull()
      // A second account with the same address keeps the invitation for it, and an underscore is no wildcard
      await addUser(WIL, 'CAL@example.com', {})
      expect(await endInvitationsToAddressOf(database, CAL)).toBe(0)
      expect(await database.botInvitation.count({ where: { email: 'cal@example.com' } })).toBe(1)
    })

    it('does not tell the owner that a person declined after the owner’s days, and tells the expiry and a later accept both', async () => {
      await addUser(WIL, 'wil@example.com', { access: 'waiting' })
      const wil = await invite('wil@example.com')
      await upkeep.run()
      told = []
      now = new Date(START.getTime() + INVITATION_DAYS * DAY + 1000)
      await upkeep.run()
      await database.user.update({ where: { id: WIL }, data: { access: 'active' } })

      expect(await service.accept(WIL, wil)).toEqual({ botId: BOT, access: 'viewer' })

      expect(told.map(({ notice }) => notice.params?.['answer'])).toEqual(['expired', 'accepted'])
      expect(new Set(told.map(({ notice }) => notice.key)).size).toBe(2)
    })

    it('gives the access of a guest who accepts anew back, and takes the wish for notices off when it becomes a viewer’s', async () => {
      await guests.grant(BOT, BEA, GUEST_ACCESS.Editor, ANN)
      await database.botGuest.updateMany({ data: { restsSince: START, notifyTrouble: true } })
      const id = await invite('bea@example.com', 'viewer')

      expect(await service.accept(BEA, id)).toEqual({ botId: BOT, access: 'viewer' })

      expect(await database.botGuest.findMany({ select: { restsSince: true, notifyTrouble: true } })).toEqual([
        { restsSince: null, notifyTrouble: false }
      ])
    })
  })

  describe('what the cabinet reads of a bot that is shared (task 22.4)', () => {
    it('tells the owner their guests, a guest the owner by name, and each who saved the newest version, never by an address', async () => {
      await addUser(WIL, 'wil@example.com', {})
      await guests.grant(BOT, BEA, GUEST_ACCESS.Editor, ANN)
      await guests.grant(BOT, WIL, GUEST_ACCESS.Viewer, ANN)
      await database.botVersion.updateMany({ where: { botId: BOT, version: 1 }, data: { authorUserId: ANN } })

      expect(await service.standingOf(ANN, BOT, BOT_ACCESS.Owner)).toMatchObject({
        access: 'owner',
        ownerName: 'Ann',
        guests: 2,
        lastSaved: { by: 'user', label: 'Ann', mine: true, version: 1 }
      })
      // A guest is told nothing of the guests, and who saved is no longer "mine"
      expect(await service.standingOf(BEA, BOT, BOT_ACCESS.Editor)).toMatchObject({
        access: 'editor',
        ownerName: 'Ann',
        guests: 0,
        lastSaved: { by: 'user', label: 'Ann', mine: false }
      })

      // A version of an editor without a name is told by the address masked
      await database.user.update({ where: { id: BEA }, data: { name: null } })
      await database.bot.update({ where: { id: BOT }, data: { version: 2 } })
      await database.botVersion.create({
        data: {
          botId: BOT,
          version: 2,
          configuration: ownerConfiguration as never,
          createdAt: START,
          author: 'user',
          authorUserId: BEA,
          changes: ['settings']
        }
      })
      const seen = await service.standingOf(ANN, BOT, BOT_ACCESS.Owner)
      expect(seen?.lastSaved).toMatchObject({ by: 'user', label: 'b***@e***.com', mine: false, version: 2 })
      expect(JSON.stringify(seen)).not.toContain('bea@example.com')
    })

    it('tells a version of the service or an admin, or of an account that is gone, with no name, and none for a bot that is gone', async () => {
      await database.botVersion.updateMany({ where: { botId: BOT }, data: { author: 'service', authorUserId: null } })
      expect((await service.standingOf(ANN, BOT, BOT_ACCESS.Owner))?.lastSaved).toMatchObject({
        by: 'service',
        label: null
      })
      await database.botVersion.updateMany({ where: { botId: BOT }, data: { author: 'admin' } })
      expect((await service.standingOf(ANN, BOT, BOT_ACCESS.Owner))?.lastSaved).toMatchObject({ by: 'admin' })
      await database.botVersion.updateMany({ where: { botId: BOT }, data: { author: 'user' } })
      expect((await service.standingOf(ANN, BOT, BOT_ACCESS.Owner))?.lastSaved).toMatchObject({
        by: 'unknown',
        label: null,
        mine: false
      })

      await database.bot.update({ where: { id: BOT }, data: { deletedAt: START } })
      expect(await service.standingOf(ANN, BOT, BOT_ACCESS.Owner)).toBeNull()
    })

    it('lists the bots shared with a user, with their owner and the access, and the guests of their own', async () => {
      await guests.grant(BOT, BEA, GUEST_ACCESS.Editor, ANN)
      await guests.grant(BOT, CAL, GUEST_ACCESS.Viewer, ANN)

      const bea = await service.sharingOfUser(BEA)
      expect(bea.shared).toMatchObject([{ id: BOT, name: 'Evening news', access: 'editor', ownerLabel: 'Ann' }])
      expect([...bea.counts]).toEqual([])
      expect([...(await service.sharingOfUser(ANN)).counts]).toEqual([[BOT, 2]])
      expect((await service.sharingOfUser(ANN)).shared).toEqual([])

      // The bot of an owner who is blocked, or of one that is gone, is shut to them, and so is its place in the list
      await database.user.update({ where: { id: ANN }, data: { access: 'blocked' } })
      expect((await service.sharingOfUser(BEA)).shared).toEqual([])
      await database.user.update({ where: { id: ANN }, data: { access: 'active' } })
      await database.bot.update({ where: { id: BOT }, data: { deletedAt: START } })
      expect((await service.sharingOfUser(BEA)).shared).toEqual([])
      expect([...(await service.sharingOfUser(ANN)).counts]).toEqual([])
    })
  })
})
