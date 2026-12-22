import { randomUUID } from 'node:crypto'
import { PostBlockKind } from '@quaerentor/kernel'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createRunSamples } from '../../src/publishing/index.js'
import { createTestDatabase } from './support/test-database.js'

describe('the sample of a run’s post in the store', () => {
  let database: Database
  let drop: () => Promise<void>
  const [user, bot, run, bare] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
  const at = new Date(Date.UTC(2026, 11, 22, 10))

  beforeAll(async () => {
    const test = await createTestDatabase('run_post_source')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await database.user.create({
      data: { id: user, email: 'ann@example.com', language: 'en', timeZone: 'Europe/Kyiv', createdAt: at }
    })
    await database.bot.create({
      data: { id: bot, userId: user, name: 'News', state: 'active', version: 2, createdAt: at, updatedAt: at }
    })
    await database.botVersion.create({
      data: { botId: bot, version: 2, configuration: { language: 'uk' }, createdAt: at }
    })
    for (const id of [run, bare]) {
      await database.run.create({
        data: {
          id,
          botId: bot,
          userId: user,
          botVersion: 2,
          trigger: 'test',
          state: 'published',
          stages: {},
          createdAt: at,
          updatedAt: at
        }
      })
    }
    await database.writtenPost.create({
      data: {
        runId: run,
        destinationId: 'main',
        botId: bot,
        blocks: [{ kind: PostBlockKind.Lines, lines: ['<b>📰 Новини</b>'] }],
        createdAt: at
      }
    })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('reads the post, the day and the language of the version that the run took', async () => {
    await expect(createRunSamples(database).of(run)).resolves.toEqual({
      language: 'uk',
      madeAt: '2026-12-22',
      body: '<b>📰 Новини</b>'
    })
  })

  it('refuses a run with no post and a run that is not there', async () => {
    await expect(createRunSamples(database).of(bare)).rejects.toThrow('wrote a post')
    await expect(createRunSamples(database).of(randomUUID())).rejects.toThrow('wrote a post')
  })
})
