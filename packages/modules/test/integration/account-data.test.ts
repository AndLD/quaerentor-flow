import { randomUUID } from 'node:crypto'
import { dataExportSchema } from '@quaerentor/contracts'
import { AccountDeletions } from '../../src/account-data/application/account-deletions.js'
import { AccountErasure } from '../../src/account-data/application/account-erasure.js'
import type { ErasureStore } from '../../src/account-data/application/deletion-repository.js'
import { deletionTokenPlace } from '../../src/account-data/application/deletion-token.js'
import { PrismaDataExportReader } from '../../src/account-data/infrastructure/prisma-data-export-reader.js'
import { PrismaDeletionRepository } from '../../src/account-data/infrastructure/prisma-deletion-repository.js'
import { PrismaErasureStore } from '../../src/account-data/infrastructure/prisma-erasure-store.js'
import { IDENTITY_REFUSAL, IdentityRefused } from '../../src/accounts/application/identity-provider.js'
import { PrismaUserRepository } from '../../src/accounts/infrastructure/prisma-user-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { createTestDatabase } from './support/test-database.js'

// The export of a user's data and the erasure of an account, against PostgreSQL (task 12.18): what the file holds and never holds, what the
// erasure deletes of one user in every table and of no one else, and a cancel against an erasure at the same moment.

const at = new Date('2026-12-10T10:00:00Z')
const ANN = '00000000-0000-4000-8000-0000000000a1'
const BOB = '00000000-0000-4000-8000-0000000000b2'
const SECRET = 'THE-SEALED-RECORD-OF-A-SECRET'

/** The ids that tell whose a row is: each of a user's rows is made of its owner's letter. */
const id = (owner: 'a' | 'b', kind: number, n = 1): string =>
  `00000000-0000-4000-${owner}${String(kind).padStart(3, '0')}-${String(n).padStart(12, '0')}`

describe('the data of an account', () => {
  let database: Database
  let drop: () => Promise<void>
  const deletions = (): PrismaDeletionRepository => new PrismaDeletionRepository(database)

  beforeAll(async () => {
    const test = await createTestDatabase('account_data')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  /** A user with a bot of each state, a run with its candidates, posts and deliveries, keys, and library entries of both kinds. */
  async function seed(owner: 'a' | 'b', userId: string): Promise<void> {
    const named = (name: string): string => `${name} of ${owner}`
    await database.user.create({
      data: {
        id: userId,
        subject: `subject-${owner}`,
        email: `${owner}@example.com`,
        name: named('name'),
        avatarKey: owner === 'a' ? 'avatars/a.jpg' : null,
        language: 'uk',
        timeZone: 'Europe/Kyiv',
        createdAt: at
      }
    })
    await database.userApiKey.create({
      data: { userId, provider: 'tavily', record: SECRET, hint: '…abcd', keyId: 'key-1', createdAt: at, updatedAt: at }
    })
    await database.userLimitOverride.create({ data: { userId, bots: 7, sentenceLength: 1500, updatedAt: at } })
    await database.session.create({
      data: {
        id: id(owner, 1),
        secretDigest: `digest-${owner}`,
        userId,
        device: 'Firefox',
        accessToken: SECRET,
        refreshToken: SECRET,
        createdAt: at,
        lastUsedAt: at,
        expiresAt: at
      }
    })
    await database.dataRequestTest.create({ data: { id: id(owner, 2), userId, sentAt: at } })
    for (const [n, deletedAt] of [
      [1, null],
      [2, at]
    ] as const) {
      const botId = id(owner, 3, n)
      await database.bot.create({
        data: {
          id: botId,
          userId,
          name: named(`bot ${String(n)}`),
          state: 'paused',
          pauseReason: 'user',
          version: 2,
          createdAt: at,
          updatedAt: at,
          deletedAt
        }
      })
      for (const version of [1, 2]) {
        await database.botVersion.create({
          data: { botId, version, configuration: { name: named('configuration') }, createdAt: at }
        })
      }
      // The own key of a bot (I-188): in the export by its hint only, and erased with the bot
      if (n === 1) {
        await database.botApiKey.create({
          data: {
            botId,
            provider: 'gemini',
            record: SECRET,
            hint: '…bkey',
            keyId: 'key-1',
            createdAt: at,
            updatedAt: at
          }
        })
      }
      // The draft of the first bot's settings (task 21.15)
      if (n === 1) {
        await database.botDraft.create({
          data: {
            botId,
            baseVersion: 2,
            revision: 3,
            configuration: { name: named('draft') },
            createdAt: at,
            updatedAt: at
          }
        })
      }
      await database.botSecret.create({
        data: {
          botId,
          destinationId: 'd1',
          record: SECRET,
          hint: '…wxyz',
          keyId: 'key-1',
          createdAt: at,
          updatedAt: at
        }
      })
      await database.requestSecret.create({
        data: { botId, name: 'api', record: SECRET, hint: '…1234', keyId: 'key-1', createdAt: at, updatedAt: at }
      })
      const runId = id(owner, 4, n)
      // The deleted bot's run never got a window
      await database.run.create({
        data: {
          id: runId,
          botId,
          userId,
          botVersion: 2,
          trigger: 'scheduled',
          state: 'published',
          windowFrom: n === 1 ? at : null,
          windowTo: n === 1 ? at : null,
          stages: { search: { state: 'done', attempts: 1 } },
          createdAt: at,
          updatedAt: at
        }
      })
      await database.runCandidate.create({
        data: {
          runId,
          position: 0,
          topicId: 't',
          query: 'q',
          title: named('candidate'),
          link: 'https://example.com/a',
          source: 'example.com',
          summary: 's',
          publishedAt: at,
          foundBy: ['tavily'],
          fate: 'taken'
        }
      })
      await database.item.create({
        data: {
          id: id(owner, 5, n),
          botId,
          runId,
          title: named('item'),
          link: 'https://example.com/a',
          normalizedLink: 'example.com/a',
          source: 'example.com',
          summary: 's',
          publishedAt: at,
          foundBy: ['tavily'],
          topicId: 't',
          importance: 0.5,
          createdAt: at
        }
      })
      await database.writtenPost.create({
        data: { runId, destinationId: 'd1', botId, blocks: [{ text: named('post') }], createdAt: at }
      })
      await database.runFixedItem.create({
        data: { runId, itemId: 'rates', botId, reason: named('item'), createdAt: at }
      })
      await database.delivery.create({
        data: {
          runId,
          destinationId: 'd1',
          botId,
          chat: '@channel',
          messages: [{ id: 5 }],
          state: 'delivered',
          deliveredAt: at,
          createdAt: at,
          updatedAt: at
        }
      })
    }
    for (const [n, visibility, addedBy] of [
      [1, 'private', userId],
      [2, 'approved', userId],
      [3, 'approved', null]
    ] as const) {
      await database.libraryEntry.create({
        data: {
          id: id(owner, 6, n),
          kind: 'feed',
          address: `https://${owner}${String(n)}.example.com/feed`,
          name: named(`entry ${String(n)}`),
          visibility,
          addedBy,
          createdAt: at,
          updatedAt: at
        }
      })
      await database.libraryUse.create({ data: { entryId: id(owner, 6, n), botId: id(owner, 3, 1), createdAt: at } })
    }
  }

  /** The number of rows each table of the service holds, to see what an erasure changed. */
  async function counts(): Promise<Record<string, number>> {
    return {
      users: await database.user.count(),
      sessions: await database.session.count(),
      userApiKeys: await database.userApiKey.count(),
      limitOverrides: await database.userLimitOverride.count(),
      bots: await database.bot.count(),
      botVersions: await database.botVersion.count(),
      botDrafts: await database.botDraft.count(),
      botSecrets: await database.botSecret.count(),
      botApiKeys: await database.botApiKey.count(),
      requestSecrets: await database.requestSecret.count(),
      runs: await database.run.count(),
      runCandidates: await database.runCandidate.count(),
      items: await database.item.count(),
      writtenPosts: await database.writtenPost.count(),
      runFixedItems: await database.runFixedItem.count(),
      deliveries: await database.delivery.count(),
      libraryEntries: await database.libraryEntry.count(),
      libraryUses: await database.libraryUse.count(),
      dataRequestTests: await database.dataRequestTest.count(),
      deletions: await database.accountDeletion.count(),
      notifications: await database.notification.count(),
      ongoingAlarms: await database.ongoingAlarm.count()
    }
  }

  /**
   * What the bots library holds of the two users (task 25.9): Ann's first bot has a profile with a picture, a block, a place and a rejected review, Bob's first
   * bot a published one; each likes the other's first bot; Ann's second bot is a copy of Bob's first, and Bob's second a copy of Ann's first.
   */
  async function seedLibrary(): Promise<void> {
    const reviewRule = id('a', 12, 1)
    await database.botReviewRule.create({
      data: { id: reviewRule, position: 1, review: true, createdAt: at, updatedAt: at }
    })
    await database.botProfile.create({
      data: {
        botId: id('a', 3, 1),
        published: false,
        publishedAt: at,
        anonymous: true,
        description: 'Ann describes her bot',
        imageKey: 'bot-images/ann-image.jpg',
        coverImageKey: null,
        coverColor: 'teal',
        blockedAt: at,
        blockedReason: 'Too many links',
        promotedOrder: 2,
        landingOrder: null,
        review: 'rejected',
        reviewReason: 'Too vague',
        reviewAskedAt: at,
        reviewedAt: at,
        reviewBasis: 'tags',
        reviewRuleId: reviewRule,
        createdAt: at,
        updatedAt: at
      }
    })
    await database.botProfile.create({
      data: {
        botId: id('b', 3, 1),
        published: true,
        publishedAt: at,
        description: 'Bob describes his bot',
        createdAt: at,
        updatedAt: at
      }
    })
    await database.botLike.createMany({
      data: [
        { botId: id('b', 3, 1), userId: ANN, createdAt: at },
        { botId: id('a', 3, 1), userId: BOB, createdAt: at }
      ]
    })
    await database.botCopy.createMany({
      data: [
        { copyBotId: id('a', 3, 2), sourceBotId: id('b', 3, 1), userId: ANN, createdAt: at },
        { copyBotId: id('b', 3, 2), sourceBotId: id('a', 3, 1), userId: BOB, createdAt: at }
      ]
    })
    await database.user.update({
      where: { id: ANN },
      data: { mayPublish: false, publishDeniedReason: 'Spam in the descriptions' }
    })
  }

  const dropLibrary = async (): Promise<void> => {
    await database.botCopy.deleteMany()
    await database.botLike.deleteMany()
    await database.botProfile.deleteMany()
    await database.botReviewRule.deleteMany()
  }

  const reset = async (): Promise<void> => {
    await dropLibrary()
    await database.libraryEntry.deleteMany()
    await database.ongoingAlarm.deleteMany()
    await database.dataRequestTest.deleteMany()
    await database.run.deleteMany()
    await database.item.deleteMany()
    await database.writtenPost.deleteMany()
    await database.runFixedItem.deleteMany()
    await database.delivery.deleteMany()
    await database.bot.deleteMany()
    await database.user.deleteMany()
  }

  beforeEach(async () => {
    await reset()
    await seed('a', ANN)
    await seed('b', BOB)
    // Each user's notifications, a user's ongoing things, and one of the admins' alarms
    await database.notification.createMany({
      data: [ANN, BOB].flatMap((userId) => [
        {
          id: randomUUID(),
          userId,
          kind: 'bot.token_lost',
          params: { botName: 'News' },
          key: 'bot.token_lost:1',
          at,
          readAt: null
        },
        {
          id: randomUUID(),
          userId,
          kind: 'admin.roles_changed',
          params: { userId: BOB },
          key: 'admin.roles_changed:1',
          at,
          readAt: at
        }
      ])
    })
    await database.ongoingAlarm.createMany({
      data: [`user:${ANN}:runs-used-up`, `user:${BOB}:runs-used-up`, 'jobs-piling-up'].map((name) => ({
        name,
        since: at
      }))
    })
  })

  describe('the export', () => {
    it("holds the user's profile, bots with every version, runs with candidates, posts, deliveries and library entries, in the contract's shape", async () => {
      const data = dataExportSchema.parse(await new PrismaDataExportReader(database).read(ANN, at))

      // An admin's event names no one else's id in the file
      expect(data.notifications.map(({ kind, params, readAt }) => [kind, params, readAt])).toEqual(
        expect.arrayContaining([
          ['bot.token_lost', { botName: 'News' }, null],
          ['admin.roles_changed', {}, at.toISOString()]
        ])
      )
      expect(data.notifications).toHaveLength(2)
      expect(data.profile).toMatchObject({
        id: ANN,
        email: 'a@example.com',
        hasAvatar: true,
        limitOverrides: { bots: 7, sentenceLength: 1500, dataRequestTestsPerDay: null }
      })
      expect(data.bots.map(({ id: botId, deletedAt }) => [botId, deletedAt !== null])).toEqual([
        [id('a', 3, 1), false],
        [id('a', 3, 2), true]
      ])
      const [bot] = data.bots
      expect(bot?.versions.map(({ version }) => version)).toEqual([1, 2])
      expect(bot?.draft).toEqual({
        baseVersion: 2,
        revision: 3,
        createdAt: at.toISOString(),
        updatedAt: at.toISOString(),
        configuration: { name: 'draft of a' }
      })
      expect(data.bots[1]?.draft).toBeUndefined()
      expect(bot?.runs).toHaveLength(1)
      expect(bot?.runs[0]).toMatchObject({
        trigger: 'scheduled',
        state: 'published',
        timeWindow: { from: at.toISOString() }
      })
      expect(bot?.runs[0]?.candidates).toHaveLength(1)
      expect(bot?.items).toHaveLength(1)
      expect(bot?.posts).toHaveLength(1)
      expect(bot?.deliveries[0]).toMatchObject({ chat: '@channel', messages: [{ id: 5 }], state: 'delivered' })
      expect(data.library.map(({ name }) => name)).toEqual(['entry 1 of a', 'entry 2 of a'])
    })

    it("holds the versions of the legal pages the user accepted, the oldest first, and none of another person's or of an unclaimed sign-up", async () => {
      const first = new Date('2026-12-01T09:00:00Z')
      await database.legalAcceptance.createMany({
        data: [
          {
            id: id('a', 8, 1),
            email: 'a@example.com',
            userId: ANN,
            document: 'privacy',
            version: '2026-12-22',
            acceptedAt: at
          },
          {
            id: id('a', 8, 2),
            email: 'a@example.com',
            userId: ANN,
            document: 'terms',
            version: '2026-11-01',
            acceptedAt: first
          },
          {
            id: id('a', 8, 3),
            email: 'a@example.com',
            userId: ANN,
            document: 'terms',
            version: '2026-12-22',
            acceptedAt: at
          },
          {
            id: id('a', 8, 4),
            email: 'a@example.com',
            userId: null,
            document: 'terms',
            version: '2026-10-01',
            acceptedAt: first
          },
          {
            id: id('b', 8, 1),
            email: 'b@example.com',
            userId: BOB,
            document: 'terms',
            version: '2026-12-22',
            acceptedAt: at
          }
        ]
      })

      const data = dataExportSchema.parse(await new PrismaDataExportReader(database).read(ANN, at))

      expect(data.legalAcceptances).toEqual([
        { document: 'terms', version: '2026-11-01', acceptedAt: first.toISOString() },
        { document: 'privacy', version: '2026-12-22', acceptedAt: at.toISOString() },
        { document: 'terms', version: '2026-12-22', acceptedAt: at.toISOString() }
      ])
      expect(JSON.stringify(data)).not.toContain('2026-10-01')
      // A user who accepted nothing has no such part
      expect(
        dataExportSchema.parse(await new PrismaDataExportReader(database).read(BOB, at)).legalAcceptances
      ).toHaveLength(1)
      await database.legalAcceptance.deleteMany({ where: { userId: BOB } })
      expect(
        dataExportSchema.parse(await new PrismaDataExportReader(database).read(BOB, at)).legalAcceptances
      ).toBeUndefined()
    })

    it("holds the tags the admins put on the user, with their colour and when, and none of another user's or a tag nobody put", async () => {
      const put = new Date('2026-12-24T08:00:00Z')
      await database.userTag.createMany({
        data: [
          { id: id('a', 11, 1), title: 'Press', titleKey: 'press', colour: 'blue', createdAt: at, updatedAt: at },
          {
            id: id('a', 11, 2),
            title: 'Beta tester',
            titleKey: 'beta tester',
            colour: 'teal',
            createdAt: at,
            updatedAt: at
          },
          {
            id: id('a', 11, 3),
            title: 'Secret of Bob',
            titleKey: 'secret of bob',
            colour: 'red',
            createdAt: at,
            updatedAt: at
          },
          { id: id('a', 11, 4), title: 'Unused', titleKey: 'unused', colour: 'pink', createdAt: at, updatedAt: at }
        ]
      })
      await database.userTagAssignment.createMany({
        data: [
          { userId: ANN, tagId: id('a', 11, 1), createdAt: put },
          { userId: ANN, tagId: id('a', 11, 2), createdAt: at },
          { userId: BOB, tagId: id('a', 11, 3), createdAt: put }
        ]
      })

      const data = dataExportSchema.parse(await new PrismaDataExportReader(database).read(ANN, at))

      expect(data.userTags).toEqual([
        { title: 'Beta tester', colour: 'teal', putAt: at.toISOString() },
        { title: 'Press', colour: 'blue', putAt: put.toISOString() }
      ])
      expect(JSON.stringify(data)).not.toContain('Secret of Bob')
      expect(JSON.stringify(data)).not.toContain('Unused')
      // Bob has his own, and a user with none has no such part
      expect(dataExportSchema.parse(await new PrismaDataExportReader(database).read(BOB, at)).userTags).toHaveLength(1)
      await database.userTagAssignment.deleteMany({ where: { userId: BOB } })
      expect(dataExportSchema.parse(await new PrismaDataExportReader(database).read(BOB, at)).userTags).toBeUndefined()
      await database.userTagAssignment.deleteMany({
        where: { tagId: { in: [id('a', 11, 1), id('a', 11, 2), id('a', 11, 3)] } }
      })
      await database.userTag.deleteMany({
        where: { id: { in: [id('a', 11, 1), id('a', 11, 2), id('a', 11, 3), id('a', 11, 4)] } }
      })
    })

    it("holds the public profiles of the user's bots, their likes and their copies, and the right to publish taken, with no picture, no rule of a review and nothing of another user", async () => {
      await seedLibrary()

      const data = dataExportSchema.parse(await new PrismaDataExportReader(database).read(ANN, at))

      expect(data.botProfiles).toEqual([
        {
          botId: id('a', 3, 1),
          published: false,
          publishedAt: at.toISOString(),
          anonymous: true,
          description: 'Ann describes her bot',
          hasImage: true,
          hasCoverImage: false,
          coverColor: 'teal',
          blockedAt: at.toISOString(),
          blockedReason: 'Too many links',
          promoted: true,
          onLandingPage: false,
          review: 'rejected',
          reviewReason: 'Too vague',
          reviewAskedAt: at.toISOString(),
          reviewedAt: at.toISOString()
        }
      ])
      expect(data.botLikes).toEqual([{ botId: id('b', 3, 1), likedAt: at.toISOString() }])
      expect(data.botCopies).toEqual([{ botId: id('a', 3, 2), sourceBotId: id('b', 3, 1), copiedAt: at.toISOString() }])
      expect(data.publishRightTaken).toEqual({ reason: 'Spam in the descriptions' })
      const text = JSON.stringify(data)
      for (const never of [
        'bot-images/ann-image.jpg',
        'reviewBasis',
        'reviewRuleId',
        'Bob describes his bot',
        id('b', 3, 2)
      ]) {
        expect(text).not.toContain(never)
      }

      // Bob's own: his profile, his like and his copy, and a right to publish that stands
      const bobs = dataExportSchema.parse(await new PrismaDataExportReader(database).read(BOB, at))
      expect(bobs.botProfiles).toHaveLength(1)
      expect(bobs.botLikes).toEqual([{ botId: id('a', 3, 1), likedAt: at.toISOString() }])
      expect(bobs.botCopies).toEqual([{ botId: id('b', 3, 2), sourceBotId: id('a', 3, 1), copiedAt: at.toISOString() }])
      expect(bobs.publishRightTaken).toBeUndefined()
      // A copy whose source is gone is in the file with no source
      await database.botCopy.update({ where: { copyBotId: id('a', 3, 2) }, data: { sourceBotId: null } })
      await database.botLike.deleteMany({ where: { userId: ANN } })
      const orphaned = dataExportSchema.parse(await new PrismaDataExportReader(database).read(ANN, at))
      expect(orphaned.botCopies).toEqual([{ botId: id('a', 3, 2), sourceBotId: null, copiedAt: at.toISOString() }])
      expect(orphaned.botLikes).toBeUndefined()
      await dropLibrary()
      await database.user.update({ where: { id: ANN }, data: { mayPublish: true, publishDeniedReason: null } })
    })

    it('holds the channels that the user switched on for the public page, with the link and the presses of each day, and none of another user (I-243)', async () => {
      await seedLibrary()
      await database.botProfile.update({
        where: { botId: id('a', 3, 1) },
        data: {
          channels: [
            { destinationId: 'news', address: '@ann_channel', name: 'Ann news', link: 'https://t.me/ann_channel' }
          ]
        }
      })
      await database.botChannelPress.createMany({
        data: [
          { botId: id('a', 3, 1), destinationId: 'news', day: new Date('2027-01-08'), presses: 3 },
          { botId: id('a', 3, 1), destinationId: 'news', day: new Date('2027-01-09'), presses: 1 },
          { botId: id('b', 3, 1), destinationId: 'news', day: new Date('2027-01-09'), presses: 40 }
        ]
      })

      const data = dataExportSchema.parse(await new PrismaDataExportReader(database).read(ANN, at))

      expect(data.botProfiles?.[0]?.channels).toEqual([
        { destinationId: 'news', name: 'Ann news', link: 'https://t.me/ann_channel' }
      ])
      expect(data.botProfiles?.[0]?.channelPresses).toEqual([
        { destinationId: 'news', day: '2027-01-08', presses: 3 },
        { destinationId: 'news', day: '2027-01-09', presses: 1 }
      ])
      expect(JSON.stringify(data)).not.toContain('@ann_channel')
      // A profile with no channel switched on has no such part, and the presses of another user's bot are not here
      expect(
        JSON.stringify(dataExportSchema.parse(await new PrismaDataExportReader(database).read(BOB, at)))
      ).not.toContain('"day":"2027-01-08"')
      await database.botChannelPress.deleteMany()
      await dropLibrary()
      await database.user.update({ where: { id: ANN }, data: { mayPublish: true, publishDeniedReason: null } })
    })

    it('has no part of the bots library for a user who has none of it', async () => {
      const data = dataExportSchema.parse(await new PrismaDataExportReader(database).read(ANN, at))

      expect(data.botProfiles).toBeUndefined()
      expect(data.botLikes).toBeUndefined()
      expect(data.botCopies).toBeUndefined()
      expect(data.publishRightTaken).toBeUndefined()
    })

    it('tells of a key or a token only whose it is, its hint and its date, and holds no record, no token and no other user', async () => {
      const text = JSON.stringify(await new PrismaDataExportReader(database).read(ANN, at))

      expect(text).toContain('…abcd')
      expect(text).toContain('…wxyz')
      expect(text).toContain('…1234')
      expect(text).toContain('…bkey')
      expect(text).not.toContain(SECRET)
      for (const forbidden of ['"record"', 'keyId', 'key-1', 'accessToken', 'refreshToken', 'digest', 'secretDigest']) {
        expect(text).not.toContain(forbidden)
      }
      // Nothing of the other user: not their id, their email, their words, nor an id of one of their rows
      for (const other of [BOB, 'b@example.com', 'of b', 'subject-b', '-b0']) expect(text).not.toContain(other)
    })

    it('is empty of bots for a user who has none, and is read at one moment of the store', async () => {
      await database.user.create({ data: { id: id('b', 9), language: 'en', timeZone: 'Europe/Kyiv', createdAt: at } })

      const data = dataExportSchema.parse(await new PrismaDataExportReader(database).read(id('b', 9), at))

      expect(data).toMatchObject({
        bots: [],
        library: [],
        apiKeys: [],
        notifications: [],
        profile: { hasAvatar: false, limitOverrides: null }
      })
    })
  })

  describe('sharing (task 22.5)', () => {
    const ANN_BOT = id('a', 3, 1)
    const BOB_BOT = id('b', 3, 1)
    const CAROL = id('b', 8)
    const invitation = (botId: string, invitedBy: string, email: string, n: number): Promise<unknown> =>
      database.botInvitation.create({
        data: {
          id: id('b', 11, n),
          botId,
          invitedBy,
          email,
          access: 'viewer',
          createdAt: at,
          expiresAt: new Date(at.getTime() + 14 * 86_400_000)
        }
      })

    const share = async (): Promise<void> => {
      await database.user.create({
        data: { id: CAROL, email: 'carol@example.org', language: 'en', timeZone: 'Europe/Kyiv', createdAt: at }
      })
      await database.botGuest.createMany({
        data: [
          { botId: ANN_BOT, userId: BOB, access: 'editor', createdAt: at, updatedAt: at },
          { botId: ANN_BOT, userId: CAROL, access: 'viewer', createdAt: at, updatedAt: at, restsSince: at },
          { botId: BOB_BOT, userId: ANN, access: 'viewer', createdAt: at, updatedAt: at }
        ]
      })
      await invitation(ANN_BOT, ANN, 'waiting-person@example.org', 1)
    }

    afterEach(async () => {
      await database.botInvitation.deleteMany()
      await database.botGuest.deleteMany()
      await database.user.deleteMany({ where: { id: CAROL } })
    })

    it('names the guests of the own bots and the bots shared with the user, and none of the settings, the invitations or the address of a guest', async () => {
      await share()

      const data = dataExportSchema.parse(await new PrismaDataExportReader(database).read(ANN, at))

      expect(data.botGuests).toEqual([
        { botId: ANN_BOT, label: 'name of b', access: 'editor', since: at.toISOString(), resting: false },
        { botId: ANN_BOT, label: 'c***@e***.org', access: 'viewer', since: at.toISOString(), resting: true }
      ])
      expect(data.sharedWithUser).toEqual([
        { botId: BOB_BOT, botName: 'bot 1 of b', access: 'viewer', since: at.toISOString(), resting: false }
      ])
      // The bots of the file are the user's own: the shared bot's settings, runs and posts are not in it
      expect(data.bots.map(({ id: botId }) => botId)).not.toContain(BOB_BOT)
      const text = JSON.stringify(data)
      for (const forbidden of ['carol@example.org', 'waiting-person', 'configuration of b', 'b@example.com']) {
        expect(text).not.toContain(forbidden)
      }
    })

    it('counts what the user made on the bots of others, the bots they have no access to now too', async () => {
      await share()
      await database.botVersion.create({
        data: { botId: BOB_BOT, version: 3, configuration: {}, createdAt: at, authorUserId: ANN }
      })
      // A draft that a test took has a number below 0 and is no version that the user saved
      await database.botVersion.create({
        data: { botId: BOB_BOT, version: -1, configuration: {}, createdAt: at, authorUserId: ANN }
      })
      await database.run.updateMany({ where: { botId: BOB_BOT }, data: { startedBy: ANN } })
      await database.botGuest.deleteMany({ where: { userId: ANN } })

      const data = dataExportSchema.parse(await new PrismaDataExportReader(database).read(ANN, at))

      expect(data.sharedWithUser).toBeUndefined()
      expect(data.madeOnOthersBots).toEqual([{ botId: BOB_BOT, versionsSaved: 1, runsStarted: 1 }])
    })

    it('adds nothing to the file of a user who shares nothing', async () => {
      const data = dataExportSchema.parse(await new PrismaDataExportReader(database).read(ANN, at))

      expect([data.botGuests, data.sharedWithUser, data.madeOnOthersBots]).toEqual([undefined, undefined, undefined])
    })

    it('ends with the erasure of the person: their access, the invitations to their address, and the author of what they saved', async () => {
      await share()
      await invitation(BOB_BOT, BOB, 'a@example.com', 2)
      await invitation(BOB_BOT, BOB, 'someone-else@example.org', 3)
      await database.botVersion.create({
        data: { botId: BOB_BOT, version: 3, configuration: {}, createdAt: at, authorUserId: ANN }
      })
      await deletions().request({
        userId: ANN,
        requestedAt: at,
        eraseAt: new Date('2027-01-09T10:00:00Z'),
        refreshToken: null
      })

      expect(await new PrismaErasureStore(database).erase(ANN, new Date('2027-01-20T10:00:00Z'))).toBe(true)

      expect(await database.botGuest.findMany({ where: { userId: ANN } })).toEqual([])
      // The address goes, the invitation lives on to its end, and the other address is untouched
      expect(
        (await database.botInvitation.findMany({ select: { email: true }, orderBy: { id: 'asc' } })).map(
          ({ email }) => email
        )
      ).toEqual([`erased-${id('b', 11, 2)}@invalid`, 'someone-else@example.org'])
      expect(
        (await database.botVersion.findUniqueOrThrow({ where: { botId_version: { botId: BOB_BOT, version: 3 } } }))
          .authorUserId
      ).toBeNull()
      // Her own bot went with its guests
      expect(await database.botGuest.count({ where: { botId: ANN_BOT } })).toBe(0)
    })
  })

  describe('the user as a reader (task 27.6)', () => {
    const ANN_CHAT = 7_200_000_001n
    const OTHER_READER = 7_200_000_002n
    const BOB_BOT = id('b', 3, 1)
    const BOB_DELETED_BOT = id('b', 3, 2)
    const RUN = id('b', 4, 1)
    const delivery = (telegramId: bigint, botId: string, runId = RUN): Promise<unknown> =>
      database.readerDelivery.create({
        data: {
          runId,
          telegramId,
          destinationId: 'digest',
          botId,
          messages: [{ id: 1_234_567 }],
          state: 'delivered',
          deliveredAt: at,
          createdAt: at,
          updatedAt: at
        }
      })
    const asReader = async (): Promise<void> => {
      await database.telegramChat.create({ data: { userId: ANN, chatId: ANN_CHAT, name: 'Ann', joinedAt: at } })
      await database.telegramReader.createMany({
        data: [ANN_CHAT, OTHER_READER].map((telegramId) => ({
          telegramId,
          nickname: `nick${String(telegramId)}`,
          name: `Reader ${String(telegramId)}`,
          language: 'uk',
          phoneLanguage: 'uk',
          state: 'stopped',
          stateAt: at,
          joinedAt: at
        }))
      })
      await database.readerBot.createMany({
        data: [
          { telegramId: ANN_CHAT, botId: BOB_BOT, addedAt: at },
          { telegramId: ANN_CHAT, botId: BOB_DELETED_BOT, addedAt: at },
          { telegramId: OTHER_READER, botId: BOB_BOT, addedAt: at }
        ]
      })
      await delivery(ANN_CHAT, BOB_BOT)
      await delivery(OTHER_READER, BOB_BOT)
      await delivery(ANN_CHAT, BOB_BOT, id('b', 4, 2))
      // The chat is named in a digest of a bot that Ann handed over, and in a code of Bob's that waits to move it
      await database.delivery.updateMany({ where: { botId: BOB_BOT }, data: { privateChat: String(ANN_CHAT) } })
      await database.telegramLinkCode.create({
        data: { userId: BOB, digest: 'bob-code', chatId: ANN_CHAT, state: 'taken', expiresAt: at }
      })
    }
    const erase = async (): Promise<void> => {
      await deletions().request({
        userId: ANN,
        requestedAt: at,
        eraseAt: new Date('2027-01-09T10:00:00Z'),
        refreshToken: null
      })
      expect(await new PrismaErasureStore(database).erase(ANN, new Date('2027-01-20T10:00:00Z'))).toBe(true)
    }

    afterEach(async () => {
      await database.readerDelivery.deleteMany()
      await database.telegramReader.deleteMany()
      await database.telegramLinkCode.deleteMany()
    })

    it('holds the record of the reader of the account, the bots they get and what was sent to them, and nothing of another reader', async () => {
      await asReader()
      const data = dataExportSchema.parse(await new PrismaDataExportReader(database).read(ANN, at))

      expect(data.reader).toEqual({
        telegramId: String(ANN_CHAT),
        nickname: `nick${String(ANN_CHAT)}`,
        name: `Reader ${String(ANN_CHAT)}`,
        language: 'uk',
        phoneLanguage: 'uk',
        state: 'stopped',
        stateAt: at.toISOString(),
        wantsBack: false,
        joinedAt: at.toISOString(),
        // The name of a bot that was deleted is not given
        bots: [
          { botId: BOB_BOT, botName: 'bot 1 of b', addedAt: at.toISOString() },
          { botId: BOB_DELETED_BOT, botName: null, addedAt: at.toISOString() }
        ].sort((one, two) => one.botId.localeCompare(two.botId)),
        posts: [BOB_BOT, BOB_BOT].map((botId, n) => ({
          runId: id('b', 4, n + 1),
          botId,
          state: 'delivered',
          deliveredAt: at.toISOString(),
          deletedAt: null
        }))
      })
      const text = JSON.stringify(data)
      expect(text).not.toContain(String(OTHER_READER))
      expect(text).not.toContain('1234567')
    })

    it('has no reader for a user whose chat is no reader’s, or who has no chat', async () => {
      expect((await new PrismaDataExportReader(database).read(ANN, at)).reader).toBeUndefined()
      await database.telegramChat.create({ data: { userId: ANN, chatId: ANN_CHAT, name: 'Ann', joinedAt: at } })
      expect((await new PrismaDataExportReader(database).read(ANN, at)).reader).toBeUndefined()
      await database.telegramChat.deleteMany()
    })

    it('is erased with the account: the record, its bots, and what was sent to the person on the bots of others, and none of another reader', async () => {
      await asReader()

      await erase()

      expect(await database.telegramReader.findMany({ select: { telegramId: true } })).toEqual([
        { telegramId: OTHER_READER }
      ])
      expect(await database.readerBot.findMany({ select: { telegramId: true } })).toEqual([
        { telegramId: OTHER_READER }
      ])
      expect(await database.readerDelivery.findMany({ select: { telegramId: true } })).toEqual([
        { telegramId: OTHER_READER }
      ])
      expect(await database.delivery.count({ where: { privateChat: String(ANN_CHAT) } })).toBe(0)
      expect(await database.telegramLinkCode.count({ where: { userId: BOB } })).toBe(0)
    })

    it('leaves a reader whose chat is no longer joined to the account: they are no one of the account by then', async () => {
      await asReader()
      await database.telegramChat.deleteMany()

      await erase()

      expect(await database.telegramReader.count({ where: { telegramId: ANN_CHAT } })).toBe(1)
    })
  })

  describe('the deletions', () => {
    const asked = (
      userId: string,
      eraseAt: Date,
      refreshToken: string | null = null
    ): Parameters<PrismaDeletionRepository['request']>[0] => ({
      userId,
      requestedAt: at,
      eraseAt,
      refreshToken
    })

    it('keep one row for a user, however many ask, and tell the user their time through their record', async () => {
      const [first, second] = await Promise.all([
        deletions().request(asked(ANN, new Date('2027-01-09T10:00:00Z'), 'record-1')),
        deletions().request(asked(ANN, new Date('2027-02-09T10:00:00Z'), 'record-2'))
      ])

      expect([first.made, second.made].sort()).toEqual([false, true])
      expect(first.deletion).toEqual(second.deletion)
      expect(await database.accountDeletion.count()).toBe(1)
      const users = new PrismaUserRepository(database)
      const user = await users.change(ANN, { name: 'Ann' })
      expect(user.eraseAt).toEqual(first.deletion.eraseAt)
      expect((await users.change(BOB, { name: 'Bob' })).eraseAt).toBeNull()
    })

    it('list the due ones, the earliest first, and remove one when cancelled', async () => {
      await deletions().request(asked(ANN, new Date('2027-01-09T10:00:00Z')))
      await deletions().request(asked(BOB, new Date('2027-01-08T10:00:00Z')))

      expect(await deletions().due(new Date('2027-01-08T12:00:00Z'))).toEqual([BOB])
      expect(await deletions().due(new Date('2027-01-10T00:00:00Z'))).toEqual([BOB, ANN])
      // Once its time has come it is not cancelled any more
      expect(await deletions().cancel(BOB, new Date('2027-01-08T10:00:00Z'))).toBeNull()
      expect((await deletions().cancel(BOB, at))?.userId).toBe(BOB)
      expect(await deletions().cancel(BOB, at)).toBeNull()
      expect(await deletions().due(new Date('2027-01-10T00:00:00Z'))).toEqual([ANN])
    })
  })

  describe('the erasure', () => {
    const due = new Date('2027-01-09T10:00:00Z')
    const now = new Date('2027-01-20T10:00:00Z')

    it("deletes the user's rows in every table and nothing of another user, leaving a public entry with no name", async () => {
      await deletions().request({ userId: ANN, requestedAt: at, eraseAt: due, refreshToken: null })
      // The tags the admins put on the two users: the tag is the service's, its rows on Ann go with her
      await database.userTag.create({
        data: { id: id('a', 10, 1), title: 'VIP', titleKey: 'vip', colour: 'amber', createdAt: at, updatedAt: at }
      })
      await database.userTagAssignment.createMany({
        data: [
          { userId: ANN, tagId: id('a', 10, 1), createdAt: at },
          { userId: BOB, tagId: id('a', 10, 1), createdAt: at }
        ]
      })
      const before = await counts()

      expect(await new PrismaErasureStore(database).erase(ANN, now)).toBe(true)

      const after = await counts()
      expect(after).toEqual({
        users: 1,
        sessions: 1,
        userApiKeys: 1,
        limitOverrides: 1,
        bots: 2,
        botVersions: 4,
        botDrafts: 1,
        botSecrets: 2,
        botApiKeys: 1,
        requestSecrets: 2,
        runs: 2,
        runCandidates: 2,
        items: 2,
        writtenPosts: 2,
        runFixedItems: 2,
        deliveries: 2,
        // Bob's three entries and the two that are no one's stay (one was Ann's); her private one goes
        libraryEntries: 5,
        // Bob's use of each of his three entries
        libraryUses: 3,
        dataRequestTests: 1,
        deletions: 0,
        // Bob's two, and what of his goes on beside what the admins were told
        notifications: 2,
        ongoingAlarms: 2
      })
      expect(before.users).toBe(2)
      expect(await database.user.findMany({ select: { id: true } })).toEqual([{ id: BOB }])
      const kept = await database.libraryEntry.findMany({
        where: { id: { in: [id('a', 6, 1), id('a', 6, 2), id('a', 6, 3)] } },
        orderBy: { id: 'asc' }
      })
      expect(kept.map(({ id: entryId, addedBy }) => [entryId, addedBy])).toEqual([
        [id('a', 6, 2), null],
        [id('a', 6, 3), null]
      ])
      // Everything left of Bob is whole
      expect(await database.bot.count({ where: { userId: BOB } })).toBe(2)
      expect(await database.libraryEntry.count({ where: { addedBy: BOB } })).toBe(2)
      // Her tags are gone, Bob's stay, and so does the tag
      expect(await database.userTagAssignment.findMany({ select: { userId: true } })).toEqual([{ userId: BOB }])
      expect(await database.userTag.count()).toBe(1)
    })

    it("erases the user's profiles, likes and copies, and keeps the copies that others made, which then name no one", async () => {
      await seedLibrary()
      await deletions().request({ userId: ANN, requestedAt: at, eraseAt: due, refreshToken: null })

      expect(await new PrismaErasureStore(database).botImageKeysOf(ANN)).toEqual(['bot-images/ann-image.jpg'])
      expect(await new PrismaErasureStore(database).erase(ANN, now)).toBe(true)

      // Ann's profile, her like and her copy are gone, and so is Bob's like of her bot
      expect(await database.botProfile.findMany({ select: { botId: true } })).toEqual([{ botId: id('b', 3, 1) }])
      expect(await database.botLike.count()).toBe(0)
      // Bob's copy of her bot stays, and says where it came from no more
      expect(await database.botCopy.findMany()).toEqual([
        { copyBotId: id('b', 3, 2), sourceBotId: null, userId: BOB, createdAt: at }
      ])
      expect(await database.bot.count({ where: { id: id('b', 3, 2) } })).toBe(1)
      // The rule of the review is the service's, and stays
      expect(await database.botReviewRule.count()).toBe(1)
      await dropLibrary()
    })

    it('does nothing for an account that is not due, one that has no deletion, and one erased already', async () => {
      const store = new PrismaErasureStore(database)
      await deletions().request({ userId: ANN, requestedAt: at, eraseAt: due, refreshToken: null })
      const before = await counts()

      expect(await store.erase(ANN, new Date('2027-01-01T00:00:00Z'))).toBe(false)
      expect(await store.erase(BOB, now)).toBe(false)
      expect(await counts()).toEqual(before)

      expect(await store.erase(ANN, now)).toBe(true)
      expect(await store.erase(ANN, now)).toBe(false)
      expect(await store.avatarKeyOf(BOB)).toBeNull()
      expect(await store.avatarKeyOf(ANN)).toBeNull()
    })

    it('reads the avatar of a user that is there', async () => {
      expect(await new PrismaErasureStore(database).avatarKeyOf(ANN)).toBe('avatars/a.jpg')
    })

    it('is wholly won by the cancel or wholly by the erasure when both come at the same moment', async () => {
      for (let attempt = 0; attempt < 8; attempt++) {
        await reset()
        await seed('a', ANN)
        await deletions().request({ userId: ANN, requestedAt: at, eraseAt: due, refreshToken: null })

        const [removed, erased] = await Promise.all([
          deletions().cancel(ANN, at),
          new PrismaErasureStore(database).erase(ANN, now)
        ])

        const survives = (await database.user.count({ where: { id: ANN } })) === 1
        expect([removed !== null, erased]).toEqual(survives ? [true, false] : [false, true])
        expect(await database.bot.count({ where: { userId: ANN } })).toBe(survives ? 2 : 0)
        expect(await database.accountDeletion.count()).toBe(0)
      }
    })

    it("is finished by the next pass after a stop between the pool's user and the rows, and never twice", async () => {
      const cipher = new FakeCipher()
      const done: string[] = []
      const warnings: string[] = []
      // The pool's user is deleted at the first pass; at the next one the kept token is refused, which is taken as done
      let poolHasUser = true
      const erasureOf = (store: PrismaErasureStore | ErasureStore): AccountErasure =>
        new AccountErasure(
          deletions(),
          store,
          {
            cipher,
            provider: {
              refresh: (token) =>
                poolHasUser
                  ? Promise.resolve({ accessToken: `access-of-${token}`, refreshToken: token })
                  : Promise.reject(new IdentityRefused(IDENTITY_REFUSAL.Credentials))
            },
            own: {
              deleteIdentity: () => {
                poolHasUser = false
                done.push('pool')
                return Promise.resolve()
              }
            }
          },
          { delete: (key) => Promise.resolve(void done.push(key)) },
          new InMemoryJobQueue(),
          { now: () => now },
          { warn: (message) => void warnings.push(message) },
          new RecordingNotifier()
        )
      await deletions().request({
        userId: ANN,
        requestedAt: at,
        eraseAt: due,
        refreshToken: cipher.encrypt('refresh-of-ann', deletionTokenPlace(ANN))
      })

      // The first pass stops before the rows
      const real = new PrismaErasureStore(database)
      await erasureOf({
        avatarKeyOf: (userId) => real.avatarKeyOf(userId),
        botImageKeysOf: (userId) => real.botImageKeysOf(userId),
        supportPictureKeysOf: (userId) => real.supportPictureKeysOf(userId),
        erase: () => Promise.reject(new Error('stopped'))
      }).eraseDue()
      expect(await database.user.count({ where: { id: ANN } })).toBe(1)
      expect(warnings).toHaveLength(1)

      const next = erasureOf(real)
      await next.eraseDue()
      await next.eraseDue()

      expect(await database.user.count({ where: { id: ANN } })).toBe(0)
      expect(await database.user.count({ where: { id: BOB } })).toBe(1)
      expect(done).toEqual(['pool', 'avatars/a.jpg', 'avatars/a.jpg'])
      // The refused token of the second pass is written down, with the user's id
      expect(warnings).toHaveLength(2)
      expect(warnings[1]).toContain(ANN)
    })

    it('erases an account now, before its time, as an admin may', async () => {
      const erasure = new AccountErasure(
        deletions(),
        new PrismaErasureStore(database),
        {
          cipher: new FakeCipher(),
          provider: { refresh: () => Promise.reject(new Error('unused')) },
          own: { deleteIdentity: () => Promise.resolve() }
        },
        { delete: () => Promise.resolve() },
        new InMemoryJobQueue(),
        { now: () => at },
        { warn: () => undefined },
        new RecordingNotifier()
      )
      await deletions().request({ userId: BOB, requestedAt: at, eraseAt: due, refreshToken: null })

      // No token was kept: the pool's user is left, and written down
      expect(await erasure.eraseNow(BOB)).toBe(true)
      expect(await erasure.eraseNow(BOB)).toBe(false)
      expect(await database.user.count({ where: { id: BOB } })).toBe(0)
      expect(await database.user.count({ where: { id: ANN } })).toBe(1)
    })

    it('is asked through the deletion of the account and its cancelling, the bots paused first', async () => {
      const paused: string[] = []
      const warnings: string[] = []
      const cipher = new FakeCipher()
      const request = new AccountDeletions(
        deletions(),
        {
          list: () => Promise.resolve([{ id: id('a', 3, 1), state: 'active' } as never]),
          pause: (_owner, botId) => Promise.resolve(void paused.push(botId) as never)
        },
        {
          accessTokenOf: () => Promise.resolve('access'),
          refreshTokenOf: () => Promise.resolve('refresh-of-ann'),
          endAll: (userId) =>
            database.session.deleteMany({ where: { userId } }).then(({ count }) => ({ ended: count, unrevoked: 0 }))
        },
        {
          own: { methodsOf: () => Promise.resolve({ password: false, google: true, authenticator: false }) },
          provider: { checkPassword: () => Promise.resolve(true), revoke: () => Promise.resolve() },
          cipher
        },
        { now: () => at },
        { warn: (message) => void warnings.push(message) },
        { endForDeletion: () => Promise.resolve() }
      )
      const user = await new PrismaUserRepository(database).change(ANN, {})

      const eraseAt = await request.request({ user, secret: 'secret' }, undefined)

      expect(eraseAt).toEqual(new Date('2027-01-09T10:00:00Z'))
      expect(paused).toEqual([id('a', 3, 1)])
      expect(await database.session.count({ where: { userId: ANN } })).toBe(0)
      expect((await new PrismaUserRepository(database).change(ANN, {})).eraseAt).toEqual(eraseAt)
      expect(await request.cancel(ANN)).toBe(true)
      expect((await new PrismaUserRepository(database).change(ANN, {})).eraseAt).toBeNull()
    })
  })
})
