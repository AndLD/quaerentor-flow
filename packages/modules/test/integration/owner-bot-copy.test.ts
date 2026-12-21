import { fileURLToPath } from 'node:url'
import { botConfigurationSchema } from '@quaerentor/contracts'
import { hintOf, type Clock } from '@quaerentor/kernel'
import { apiKeyPlace } from '../../src/accounts/index.js'
import { tokenPlace } from '../../src/bots/index.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import {
  CopyRefused,
  LegacyMigration,
  OwnerBotCopy,
  PrismaMigrationStore,
  readLegacyExport,
  type ChatDirectory,
  type CopyOptions,
  type CopyReport,
  type CopyValues,
  type TelegramChat
} from '../../src/migration/index.js'
import { generateSecretKeyPair, HybridSecretCipher } from '../../src/secrets/index.js'
import { createTestDatabase } from './support/test-database.js'

// The copy of the owner's bot of 0.1.x (task 16.10) on a real PostgreSQL, with the export of the fixtures and a Telegram of the test

const OWNER = '00000000-0000-4000-8000-0000000000aa'
const ROLE = '00000000-0000-4000-8000-0000000000bb'
const EXPORT = fileURLToPath(new URL('../fixtures/legacy-export', import.meta.url))
const clock: Clock = { now: () => new Date('2026-12-19T10:00:00Z') }
const keys = generateSecretKeyPair('copy')
const cipher = new HybridSecretCipher(keys.publicKey, keys.privateKey)
const values: CopyValues = {
  channel: '-1002000000000',
  botToken: '555555555:AAcopyBotTokenOfTheTest000000000000',
  geminiKey: 'AIzaCopyKeyOfTheTest00000000000000000001',
  tavilyKey: 'tvly-testkeyofthefixture000000'
}

/** Telegram as the test says it: the chats by every name they are asked by, and what the copy's bot may do. */
class Chats implements ChatDirectory {
  readonly asked: string[] = []
  rightsOfBot = { post: true, remove: true }
  known: Record<string, TelegramChat> = {
    '-1002000000000': { id: -1002000000000, title: 'Test', username: null, group: false, forum: false },
    '@owner_channel': { id: -1003000000000, title: 'Real', username: 'owner_channel', group: false, forum: false }
  }

  bot = (): Promise<{ id: number; username: string }> => Promise.resolve({ id: 555555555, username: 'copy_bot' })

  chat = (_token: string, chat: string): Promise<TelegramChat> => {
    this.asked.push(chat)
    const known = this.known[chat]
    return known === undefined ? Promise.reject(new Error('chat not found')) : Promise.resolve(known)
  }

  rights = (): Promise<{ post: boolean; remove: boolean }> => Promise.resolve(this.rightsOfBot)
}

describe('the copy of the owner’s bot of 0.1.x', () => {
  let database: Database
  let drop: () => Promise<void>
  let chats: Chats
  const data = readLegacyExport(EXPORT, `${EXPORT}/news-bot.env`)

  const copy = (options: Partial<CopyOptions> = {}, changed: Partial<CopyValues> = {}): Promise<CopyReport> =>
    new OwnerBotCopy(new PrismaMigrationStore(database), chats, cipher, clock).run(
      data,
      { ...values, ...changed },
      { botName: 'News digest (copy)', apply: false, ...options }
    )

  const counts = async (): Promise<number[]> => [
    await database.bot.count(),
    await database.botSecret.count(),
    await database.userApiKey.count(),
    await database.run.count(),
    await database.item.count(),
    await database.delivery.count()
  ]

  beforeAll(async () => {
    const test = await createTestDatabase('owner_bot_copy')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(() => {
    chats = new Chats()
  })

  it('refuses until the owner has signed in: it never makes an account', async () => {
    await expect(copy()).rejects.toThrow(/not exactly one super-admin/)
    await expect(copy({ owner: OWNER, apply: true })).rejects.toThrow(/sign in to the website first/)
    expect(await database.user.count()).toBe(0)
  })

  it('takes the one super-admin as the owner, and writes nothing in a dry run', async () => {
    await database.user.create({ data: { id: OWNER, language: 'uk', timeZone: 'Europe/Kyiv', createdAt: clock.now() } })
    const role = await database.role.findFirst({ where: { builtIn: true } })
    const roleId =
      role?.id ??
      (
        await database.role.create({
          data: { id: ROLE, name: 'super-admin', permissions: [], builtIn: true, createdAt: clock.now() }
        })
      ).id
    await database.userRole.create({ data: { userId: OWNER, roleId, grantedAt: clock.now() } })

    const report = await copy()

    expect(report.channel).toMatchObject({ id: -1002000000000, title: 'Test' })
    expect(report.kept.map(({ username }) => username)).toEqual(['owner_channel'])
    expect(report.present).toBe(false)
    expect(report.migration.tables.find(({ table }) => table === 'deliveries')?.planned).toBe(0)
    expect(await counts()).toEqual([0, 0, 0, 0, 0, 0])
  })

  it.each([
    ['the channel of 0.1.x', { channel: '@owner_channel' }],
    ['the publisher bot of 0.1.x', { botToken: '123456789:AAanotherTokenOfTheSameBot000000000' }]
  ])('refuses %s with --apply, asks Telegram nothing and writes nothing', async (_case, changed) => {
    await expect(copy({ apply: true }, changed)).rejects.toThrow(CopyRefused)
    expect(chats.asked).toEqual([])
    expect(await counts()).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('refuses the channel of 0.1.x asked by its id, and a bot that cannot delete', async () => {
    await expect(copy({ apply: true }, { channel: '-1003000000000' })).rejects.toThrow()
    chats.known['-1003000000000'] = chats.known['@owner_channel'] as TelegramChat
    await expect(copy({ apply: true }, { channel: '-1003000000000' })).rejects.toThrow(/under another name/)
    chats.rightsOfBot = { post: true, remove: false }
    await expect(copy({ apply: true })).rejects.toThrow(/post and delete/)
    expect(await counts()).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('takes a topic of a group for the test channel: another topic of a group of 0.1.x is another channel', async () => {
    const group = { id: -1003000000000, title: 'Group', username: null, group: true, forum: true }
    chats.known['-1003000000000'] = group
    chats.known['@owner_channel'] = group
    chats.rightsOfBot = { post: false, remove: true }

    const report = await copy({}, { channel: '-1003000000000/42' })

    expect(report.channel).toEqual(group)
    expect(chats.asked).toEqual(['-1003000000000', '@owner_channel'])
    chats.known['-1003000000000'] = { ...group, forum: false }
    await expect(copy({ apply: true }, { channel: '-1003000000000/42' })).rejects.toThrow(/not a group with topics/)
    // The group itself, written without a topic, is where 0.1.x posts
    chats.known['-1003000000000'] = group
    await expect(copy({ apply: true }, { channel: '-1003000000000' })).rejects.toThrow(/under another name/)
    expect(await counts()).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('refuses the admin chat of 0.1.x asked by another name', async () => {
    const id = Number(data.environment['ADMIN_CHAT_ID'])
    chats.known['@ops_room'] = { id, title: 'Ops', username: 'ops_room', group: true, forum: false }

    await expect(copy({ apply: true }, { channel: '@ops_room' })).rejects.toThrow(/admin chat/)
    expect(await counts()).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('refuses when the account holds another key of Gemini, which the copy would use', async () => {
    await database.userApiKey.create({
      data: {
        userId: OWNER,
        provider: 'gemini',
        record: 'r',
        hint: hintOf('another-key-9999'),
        keyId: 'copy',
        createdAt: clock.now(),
        updatedAt: clock.now()
      }
    })

    await expect(copy({ apply: true })).rejects.toThrow(/another key of Gemini/)
    expect(await database.bot.count()).toBe(0)
    await database.userApiKey.deleteMany()
  })

  it('copies the bot paused, with the test channel, its own bot and keys, its history and no delivery', async () => {
    const report = await copy({ apply: true })

    expect(report.migration.applied).toBe(true)
    expect(await counts()).toEqual([1, 1, 2, 4, 3, 0])
    const bot = await database.bot.findFirstOrThrow({ include: { versions: true, secrets: true } })
    expect(bot).toMatchObject({ name: 'News digest (copy)', state: 'paused', pauseReason: 'user', userId: OWNER })
    const configuration = botConfigurationSchema.parse(bot.versions[0]?.configuration)
    expect(configuration.destinations.map(({ id, channel }) => [id, channel])).toEqual([['main', values.channel]])
    expect(JSON.stringify(configuration)).not.toContain('@owner_channel')
    expect(cipher.decrypt(String(bot.secrets[0]?.record), tokenPlace(bot.id, 'main'))).toBe(values.botToken)
    const gemini = await database.userApiKey.findUniqueOrThrow({
      where: { userId_provider: { userId: OWNER, provider: 'gemini' } }
    })
    expect(cipher.decrypt(gemini.record, apiKeyPlace(OWNER, 'gemini'))).toBe(values.geminiKey)
  })

  it('writes nothing the second time', async () => {
    const before = await counts()

    const report = await copy({ apply: true })

    expect(report.present).toBe(true)
    expect(report.migration.tables.every(({ written }) => written === 0)).toBe(true)
    expect(await counts()).toEqual(before)
  })

  it.each([
    ['another channel', { channel: '-1002000000000' + '1' }],
    ['another bot', { botToken: '666666666:AAanotherCopyBotTokenOfTheTest00000001' }]
  ])('refuses %s for the copy that is there, rather than name what it does not use', async (_case, changed) => {
    chats.known['-10020000000001'] = {
      id: -10020000000001,
      title: 'Another',
      username: null,
      group: false,
      forum: false
    }

    await expect(copy({ apply: true }, changed)).rejects.toThrow(/in the service already with another channel/)
  })

  it('leaves the copy as it is when the move of the real channel runs after it, which makes a bot beside it', async () => {
    const copied = await database.bot.findFirstOrThrow()

    await new LegacyMigration(new PrismaMigrationStore(database), cipher, clock).run(data, {
      owner: OWNER,
      botName: 'News digest',
      apply: true
    })

    expect(await database.bot.count()).toBe(2)
    expect(await database.run.count()).toBe(8)
    expect(await database.delivery.count({ where: { botId: copied.id } })).toBe(0)
    expect(await database.delivery.count()).toBe(2)
  })
})
