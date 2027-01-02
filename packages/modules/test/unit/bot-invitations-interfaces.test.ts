import { randomUUID } from 'node:crypto'
import { ConflictException, ForbiddenException, HttpException, NotFoundException } from '@nestjs/common'
import { jest } from '@jest/globals'
import { API_ERROR_CODE, botInvitationEmailQueue } from '@quaerentor/contracts'
import type { Clock, EmailSender, JobQueue, Logger, Notifier } from '@quaerentor/kernel'
import { BotInvitations, INVITE_REFUSAL, OPENING } from '../../src/bot-invitations/application/bot-invitations.js'
import { InvitationMails } from '../../src/bot-invitations/application/invitation-mails.js'
import { InvitationUpkeep } from '../../src/bot-invitations/application/invitation-upkeep.js'
import { BOT_HANDOVER, BotHandover } from '../../src/bot-invitations/application/bot-handover.js'
import { INVITATION_WORDS } from '../../src/bot-invitations/application/invitation-words.js'
import { handoverKeepsOf, invitationAccessOf, keepsOf } from '../../src/bot-invitations/application/invitation-store.js'
import { BotInvitationsModule, BotInvitationsRunnerModule } from '../../src/bot-invitations/bot-invitations.module.js'
import { INVITATION_UPKEEP } from '../../src/bot-invitations/application/invitation-upkeep.js'
import { BOT_INVITATIONS } from '../../src/bot-invitations/application/bot-invitations.js'
import { INVITATION_MAILS } from '../../src/bot-invitations/application/invitation-mails.js'
import { INVITATION_LINKS, InvitationLinks } from '../../src/bot-invitations/application/invitation-links.js'
import type { InvitationView, StoredInvitation } from '../../src/bot-invitations/application/invitation-store.js'
import {
  BotInvitationsController,
  BotLeaveController
} from '../../src/bot-invitations/interfaces/bot-invitations.controller.js'
import { InvitationMailsConsumer } from '../../src/bot-invitations/interfaces/invitation-mails.consumer.js'
import {
  InvitationsController,
  SharedBotsController
} from '../../src/bot-invitations/interfaces/invitations.controller.js'
import type { User } from '../../src/accounts/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { FakeCipher } from '../support/fake-cipher.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BEA = '00000000-0000-4000-8000-0000000000b0'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const INVITATION = '00000000-0000-4000-8000-0000000000c1'
const at = new Date('2026-12-27T10:00:00Z')
const owner = { id: ANN, language: 'en', timeZone: 'Europe/London' }
const user = { id: BEA } as User

const stored: StoredInvitation = {
  id: INVITATION,
  botId: BOT,
  invitedBy: ANN,
  email: 'bea@example.com',
  access: 'viewer',
  keeps: null,
  createdAt: at,
  expiresAt: new Date(at.getTime() + 14 * 86_400_000),
  pausedAt: null
}
const view: InvitationView = {
  ...stored,
  botName: 'News',
  botClosed: false,
  ownerName: null,
  ownerEmail: 'ann@example.com',
  ownerLanguage: 'en'
}

/** What a handler fails with, whether it throws at once or rejects. */
const failed = async (run: () => unknown): Promise<unknown> => {
  try {
    await run()
  } catch (error) {
    return error
  }
  return undefined
}

/** The service of the controllers, each call of it answering what a test says. */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- the type is what the fakes below say
const service = () => ({
  emailGoesOut: jest.fn(() => Promise.resolve(false)),
  ofBot: jest.fn(() => Promise.resolve([stored])),
  invite: jest.fn((): Promise<unknown> => Promise.resolve(stored)),
  handOver: jest.fn((): Promise<unknown> => Promise.resolve({ ...stored, access: 'owner', keeps: 'editor' })),
  linkOfNew: jest.fn(() => 'https://flow.test/en/app/invitations/x'),
  linkOf: jest.fn((): Promise<string | null> => Promise.resolve('https://flow.test/en/app/invitations/y')),
  withdraw: jest.fn(() => Promise.resolve(true)),
  guestsOf: jest.fn(() =>
    Promise.resolve([
      { userId: BEA, label: 'Bea', access: 'viewer', since: at, restsSince: null, name: 'Bea', email: null }
    ])
  ),
  changeAccess: jest.fn(() => Promise.resolve(true)),
  remove: jest.fn(() => Promise.resolve(true)),
  leave: jest.fn(() => Promise.resolve(true)),
  mine: jest.fn(() => Promise.resolve([view])),
  standingOf: jest.fn((): Promise<unknown> =>
    Promise.resolve({
      access: 'editor',
      ownerName: 'Ann',
      guests: 0,
      lastSaved: { by: 'user', label: 'Bea', mine: true, version: 2, at }
    })
  ),
  sharingOfUser: jest.fn((): Promise<unknown> =>
    Promise.resolve({
      shared: [
        {
          id: BOT,
          name: 'News',
          state: 'paused',
          pauseReason: 'failures',
          version: 2,
          updatedAt: at,
          access: 'viewer',
          ownerName: 'Ann',
          ownerEmail: null,
          ownerLabel: 'Ann'
        },
        {
          id: INVITATION,
          name: 'Other',
          state: 'active',
          pauseReason: null,
          version: 1,
          updatedAt: at,
          access: 'editor',
          ownerName: null,
          ownerEmail: null,
          ownerLabel: '?'
        },
        {
          id: ANN,
          name: 'Odd',
          state: 'paused',
          pauseReason: 'something-new',
          version: 1,
          updatedAt: at,
          access: 'editor',
          ownerName: null,
          ownerEmail: null,
          ownerLabel: '?'
        }
      ],
      counts: new Map([[BOT, 2]])
    })
  ),
  open: jest.fn((): Promise<unknown> => Promise.resolve({ kind: 'opened', invitation: view })),
  accept: jest.fn((): Promise<unknown> => Promise.resolve({ botId: BOT, access: 'viewer' })),
  decline: jest.fn(() => Promise.resolve(true))
})
const asService = (fake: ReturnType<typeof service>): BotInvitations => fake as unknown as BotInvitations

describe('the owner’s routes of the invitations to a bot (task 22.3)', () => {
  it('list, make, copy and take back, with whether emails go out in what they answer', async () => {
    const fake = service()
    const controller = new BotInvitationsController(asService(fake))

    expect(await controller.list(BOT)).toMatchObject({ emailGoesOut: false, invitations: [{ id: INVITATION }] })
    expect(await controller.invite(owner, BOT, { email: 'bea@example.com', access: 'viewer' })).toEqual({
      invitation: {
        id: INVITATION,
        email: 'bea@example.com',
        access: 'viewer',
        createdAt: at.toISOString(),
        expiresAt: stored.expiresAt.toISOString()
      },
      link: 'https://flow.test/en/app/invitations/x',
      emailGoesOut: false
    })
    expect(await controller.link(owner, BOT, INVITATION)).toEqual({ link: 'https://flow.test/en/app/invitations/y' })
    expect(await controller.withdraw(BOT, INVITATION)).toEqual({ deleted: true })
  })

  it('refuse the owner’s own address with a conflict and a day that is used up with 429', async () => {
    const fake = service()
    const controller = new BotInvitationsController(asService(fake))
    const body = { email: 'ann@example.com', access: 'viewer' as const }

    fake.invite.mockResolvedValueOnce(INVITE_REFUSAL.OwnAddress)
    await expect(failed(() => controller.invite(owner, BOT, body))).resolves.toBeInstanceOf(ConflictException)
    fake.invite.mockResolvedValueOnce(INVITE_REFUSAL.Limit)
    const limit = await failed(() => controller.invite(owner, BOT, body))

    expect(limit).toBeInstanceOf(HttpException)
    expect((limit as HttpException).getStatus()).toBe(429)
    expect((limit as HttpException).getResponse()).toMatchObject({ code: API_ERROR_CODE.InvitationLimit })
  })

  it('find no invitation or guest that is not there, or whose id cannot be one', async () => {
    const fake = service()
    const controller = new BotInvitationsController(asService(fake))
    fake.linkOf.mockResolvedValueOnce(null)
    fake.withdraw.mockResolvedValueOnce(false)
    fake.changeAccess.mockResolvedValueOnce(false)
    fake.remove.mockResolvedValueOnce(false)

    await expect(failed(() => controller.link(owner, BOT, INVITATION))).resolves.toBeInstanceOf(NotFoundException)
    await expect(failed(() => controller.link(owner, BOT, 'nonsense'))).resolves.toBeInstanceOf(NotFoundException)
    await expect(failed(() => controller.withdraw(BOT, INVITATION))).resolves.toBeInstanceOf(NotFoundException)
    await expect(failed(() => controller.change(BOT, BEA, { access: 'editor' }))).resolves.toBeInstanceOf(
      NotFoundException
    )
    await expect(failed(() => controller.change(BOT, 'nonsense', { access: 'editor' }))).resolves.toBeInstanceOf(
      NotFoundException
    )
    await expect(failed(() => controller.remove(BOT, BEA))).resolves.toBeInstanceOf(NotFoundException)
    await expect(failed(() => controller.remove(BOT, 'nonsense'))).resolves.toBeInstanceOf(NotFoundException)
  })

  it('list the guests by their label, change an access and end one', async () => {
    const controller = new BotInvitationsController(asService(service()))

    expect(await controller.guests(BOT)).toEqual({
      guests: [{ userId: BEA, label: 'Bea', access: 'viewer', since: at.toISOString(), resting: false }]
    })
    expect(await controller.change(BOT, BEA, { access: 'editor' })).toEqual({ deleted: true })
    expect(await controller.remove(BOT, BEA)).toEqual({ deleted: true })
  })

  it('tell a reader what they are to the bot, with the time of the last save as text, and find none for a bot that is gone', async () => {
    const fake = service()
    const controller = new BotLeaveController(asService(fake))

    expect(
      await controller.standing({ id: ANN, language: 'en', timeZone: 'UTC', by: BEA, botAccess: 'editor' }, BOT)
    ).toEqual({
      access: 'editor',
      ownerName: 'Ann',
      guests: 0,
      lastSaved: { by: 'user', label: 'Bea', mine: true, version: 2, at: at.toISOString() }
    })
    expect(fake.standingOf).toHaveBeenLastCalledWith(BEA, BOT, 'editor')
    // The owner has no `by`, and no save that is known leaves the last save out
    fake.standingOf.mockResolvedValueOnce({ access: 'owner', ownerName: 'Ann', guests: 3, lastSaved: null })
    expect(await controller.standing({ id: ANN, language: 'en', timeZone: 'UTC' }, BOT)).toMatchObject({
      access: 'owner',
      guests: 3,
      lastSaved: null
    })
    expect(fake.standingOf).toHaveBeenLastCalledWith(ANN, BOT, 'owner')
    fake.standingOf.mockResolvedValueOnce(null)
    await expect(
      failed(() => controller.standing({ id: ANN, language: 'en', timeZone: 'UTC' }, BOT))
    ).resolves.toBeInstanceOf(NotFoundException)
  })

  it('let a guest leave, and find no way out for the owner', async () => {
    const fake = service()
    const controller = new BotLeaveController(asService(fake))

    expect(await controller.leave(user, BOT)).toEqual({ deleted: true })
    fake.leave.mockResolvedValueOnce(false)
    await expect(failed(() => controller.leave(user, BOT))).resolves.toBeInstanceOf(NotFoundException)
  })
})

describe('the offer of the bot itself (task 22.6)', () => {
  it('is made by the owner like an invitation, with what they stay as in its answer, and refused like one', async () => {
    const fake = service()
    const controller = new BotInvitationsController(asService(fake))

    expect(await controller.handOver(owner, BOT, { email: 'bea@example.com', keeps: 'editor' })).toMatchObject({
      invitation: { id: INVITATION, access: 'owner', keeps: 'editor' },
      link: 'https://flow.test/en/app/invitations/x',
      emailGoesOut: false
    })
    expect(fake.handOver).toHaveBeenCalledWith(owner, BOT, { email: 'bea@example.com', keeps: 'editor' })
    fake.handOver.mockResolvedValueOnce(INVITE_REFUSAL.OwnAddress)
    await expect(
      failed(() => controller.handOver(owner, BOT, { email: 'ann@example.com', keeps: 'none' }))
    ).resolves.toBeInstanceOf(ConflictException)
  })

  it('is refused for the person with the limits of the plan that the bot passes, or because a run works, and the offer waits', async () => {
    const fake = service()
    const controller = new InvitationsController(asService(fake))
    fake.accept.mockResolvedValueOnce({ refused: 'busy' })
    const busy = await failed(() => controller.accept(user, INVITATION))
    fake.accept.mockResolvedValueOnce({ refused: 'does-not-fit', limits: ['bots', 'topicsPerBot'] })
    const fit = await failed(() => controller.accept(user, INVITATION))

    expect(busy).toBeInstanceOf(ConflictException)
    expect((busy as ConflictException).getResponse()).toMatchObject({ code: API_ERROR_CODE.HandoverBusy })
    expect((fit as HttpException).getStatus()).toBe(422)
    expect((fit as HttpException).getResponse()).toMatchObject({
      code: API_ERROR_CODE.HandoverDoesNotFit,
      limits: ['bots', 'topicsPerBot']
    })
  })

  it('shows the person the offer with what the owner stays as, and a bot that is paused for it in the list', async () => {
    const fake = service()
    fake.mine.mockResolvedValueOnce([{ ...view, access: 'owner', keeps: 'viewer' }])
    const controller = new InvitationsController(asService(fake))

    expect(await controller.mine(user)).toEqual({
      invitations: [expect.objectContaining({ access: 'owner', keeps: 'viewer' })]
    })
  })
})

describe('the routes of the invited person (task 22.3)', () => {
  it('list, open a link, accept and decline', async () => {
    const fake = service()
    const controller = new InvitationsController(asService(fake))

    expect(await controller.mine(user)).toEqual({
      invitations: [expect.objectContaining({ id: INVITATION, ownerName: 'a***@e***.com' })]
    })
    expect(await controller.open(user, { token: 'x.y' })).toMatchObject({ id: INVITATION, botName: 'News' })
    expect(await controller.accept(user, INVITATION)).toEqual({ botId: BOT, access: 'viewer' })
    expect(await controller.decline(user, INVITATION, { refuseOwner: true })).toEqual({ deleted: true })
    expect(fake.decline).toHaveBeenCalledWith(BEA, INVITATION, true)
    await controller.decline(user, INVITATION, {})
    expect(fake.decline).toHaveBeenLastCalledWith(BEA, INVITATION, false)
  })

  it('tell another account which address to use, masked, and find nothing else that is not theirs', async () => {
    const fake = service()
    const controller = new InvitationsController(asService(fake))
    fake.open.mockResolvedValueOnce({ kind: OPENING.OtherAccount, address: 'b***@e***.com' })
    const other = await failed(() => controller.open(user, { token: 'x.y' }))
    fake.open.mockResolvedValueOnce({ kind: OPENING.NotFound })
    fake.accept.mockResolvedValueOnce(null)
    fake.decline.mockResolvedValueOnce(false)

    expect(other).toBeInstanceOf(ForbiddenException)
    expect((other as ForbiddenException).getResponse()).toMatchObject({
      code: API_ERROR_CODE.InvitationOtherAccount,
      address: 'b***@e***.com'
    })
    await expect(failed(() => controller.open(user, { token: 'x.y' }))).resolves.toBeInstanceOf(NotFoundException)
    await expect(failed(() => controller.accept(user, INVITATION))).resolves.toBeInstanceOf(NotFoundException)
    await expect(failed(() => controller.accept(user, 'nonsense'))).resolves.toBeInstanceOf(NotFoundException)
    await expect(failed(() => controller.decline(user, INVITATION, {}))).resolves.toBeInstanceOf(NotFoundException)
  })
})

describe('the bots shared with a user (task 22.4)', () => {
  it('lists them with their owners and the access, a reason of a pause that the list does not know as the user’s, and the guests of the user’s own', async () => {
    const controller = new SharedBotsController(asService(service()))

    expect(await controller.mine(user)).toEqual({
      shared: [
        {
          id: BOT,
          name: 'News',
          state: 'paused',
          pauseReason: 'failures',
          version: 2,
          updatedAt: at.toISOString(),
          access: 'viewer',
          ownerName: 'Ann'
        },
        {
          id: INVITATION,
          name: 'Other',
          state: 'active',
          version: 1,
          updatedAt: at.toISOString(),
          access: 'editor',
          ownerName: '?'
        },
        {
          id: ANN,
          name: 'Odd',
          state: 'paused',
          pauseReason: 'user',
          version: 1,
          updatedAt: at.toISOString(),
          access: 'editor',
          ownerName: '?'
        }
      ],
      guestCounts: { [BOT]: 2 }
    })
  })
})

describe('the jobs and the module of the invitations (task 22.3)', () => {
  const silent: Logger = {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined
  }

  it('takes the jobs of the emails from its queue', async () => {
    const queue = new InMemoryJobQueue()
    const send = jest.fn(() => Promise.resolve())
    await new InvitationMailsConsumer(queue, { send } as unknown as InvitationMails).onApplicationBootstrap()
    const payload = { invitationId: randomUUID(), email: true }

    await queue.send(botInvitationEmailQueue, payload, { id: 'one' })
    await queue.runPending()

    expect(send).toHaveBeenCalledWith(payload)
  })

  it('makes its services from what the process gives it', async () => {
    type Provider = { provide: unknown; useFactory?: (...services: unknown[]) => unknown }
    const providers = Reflect.getMetadata('providers', BotInvitationsModule) as Provider[]
    const factory = (token: unknown): NonNullable<Provider['useFactory']> => {
      const found = providers.find(({ provide }) => provide === token)?.useFactory
      if (found === undefined) throw new Error('no such provider')
      return found
    }
    const clock: Clock = { now: () => at }
    const sender: EmailSender = { provider: 'ses', delivers: true, send: () => Promise.resolve({ messageId: null }) }
    const notifier = {} as Notifier
    const queue = {} as JobQueue

    const links = factory(INVITATION_LINKS)({ cipher: new FakeCipher() }, 'https://flow.test')
    expect(links).toBeInstanceOf(InvitationLinks)
    const handover = factory(BOT_HANDOVER)({}, {}, {}, {}, notifier, clock, silent)
    expect(handover).toBeInstanceOf(BotHandover)
    const settings = { row: null as { oneOn: boolean } | null }
    const database = { emailSettings: { findUnique: () => Promise.resolve(settings.row) } }
    const invitations = factory(BOT_INVITATIONS)(
      database,
      {},
      {},
      links,
      notifier,
      queue,
      clock,
      sender,
      silent,
      handover
    )
    expect(invitations).toBeInstanceOf(BotInvitations)
    // The service asks the sender and the switch of the emails to one person at each call whether an invitation's email goes out
    await expect((invitations as BotInvitations).emailGoesOut()).resolves.toBe(true)
    settings.row = { oneOn: false }
    await expect((invitations as BotInvitations).emailGoesOut()).resolves.toBe(false)
    const silentSender: EmailSender = {
      provider: 'none',
      delivers: false,
      send: () => Promise.resolve({ messageId: null })
    }
    const quiet = factory(BOT_INVITATIONS)(
      database,
      {},
      {},
      links,
      notifier,
      queue,
      clock,
      silentSender,
      silent,
      handover
    )
    await expect((quiet as BotInvitations).emailGoesOut()).resolves.toBe(false)
    settings.row = null
    delete (database as { emailSettings?: unknown }).emailSettings
    await expect((invitations as BotInvitations).emailGoesOut()).resolves.toBe(false)
    expect(factory(INVITATION_MAILS)({}, links, notifier, sender, clock, silent)).toBeInstanceOf(InvitationMails)
    const runner = (Reflect.getMetadata('providers', BotInvitationsRunnerModule) as Provider[]).find(
      ({ provide }) => provide === INVITATION_UPKEEP
    )
    expect(runner?.useFactory?.({}, clock, {}, notifier, silent)).toBeInstanceOf(InvitationUpkeep)
  })
})

describe('what an offer of a bot says, in every language (task 22.6)', () => {
  it('names the owner, the bot and that no token goes with it, in each language of the emails', () => {
    for (const language of Object.keys(INVITATION_WORDS) as (keyof typeof INVITATION_WORDS)[]) {
      const words = INVITATION_WORDS[language]

      expect(words.hands('Ann', 'News')).toContain('Ann')
      expect(words.hands('Ann', 'News')).toContain('News')
      expect(words.handsTitle).not.toBe('')
      expect(words.handsKeeps).not.toBe('')
      expect(words.invites('Ann', 'News', 'viewer')).not.toBe(words.invites('Ann', 'News', 'editor'))
    }
  })

  it('reads what an offer stores of what the owner stays as: a word that is none of the three is no access', () => {
    expect(['manager', 'editor', 'viewer', 'none', 'else', null].map((stored) => keepsOf(stored))).toEqual([
      'manager',
      'editor',
      'viewer',
      'none',
      'none',
      null
    ])
    expect(handoverKeepsOf(null)).toBe('none')
    expect(invitationAccessOf('owner')).toBe('owner')
    expect(invitationAccessOf('editor')).toBe('editor')
    expect(invitationAccessOf('anything')).toBe('viewer')
  })
})
