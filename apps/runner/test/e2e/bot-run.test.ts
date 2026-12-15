import type { INestApplicationContext } from '@nestjs/common'
import { maintenanceQueue } from '@quaerentor/contracts'
import { DEFAULT_RUNNER_GROUP } from '@quaerentor/kernel'
import { apiKeyPlace } from '@quaerentor/modules/accounts'
import { BOTS, type Bots, tokenPlace } from '@quaerentor/modules/bots'
import { createDatabase, migrateDatabase, type Database } from '@quaerentor/modules/database'
import { createLogger } from '@quaerentor/modules/logging'
import { BullMqJobQueue } from '@quaerentor/modules/queue'
import { RUNS, type Runs } from '@quaerentor/modules/runs'
import { generateSecretKeyPair, HybridSecretCipher } from '@quaerentor/modules/secrets'
import { createRunner } from '../../src/create-runner.js'
import { createdBot } from '../../../../packages/modules/test/support/plans/created-bot.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { ownerConfiguration } from '../../../../packages/modules/test/support/owner-configuration.js'
import { TelegramStub } from '../../../../packages/modules/test/support/publishing/telegram-stub.js'
import {
  createGeminiStub,
  createTavilyStub,
  geminiAnswer,
  GeminiRoute,
  TavilyRoute
} from '../../../../packages/modules/test/support/search/stubs/replay-stub.js'

// The end-to-end spec of a bot's run (task 11.6): the runner as it runs in production (its composition, the store, BullMQ on Redis), a
// bot made as the API makes it, and the outside services as stub servers. Needs Docker and Node.js 24.7 or later.

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
const NEW_YORK_TOKEN = '987654321:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
const DAY = 24 * 60 * 60 * 1000
let now = new Date('2026-12-12T10:00:00Z')

/** Waits until `check` holds, asking every 100 ms, for at most 20 s. */
async function eventually(check: () => Promise<boolean>): Promise<void> {
  for (let tries = 0; tries < 200; tries += 1) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('the runner did not get there in time')
}

describe("a bot's run through the runner", () => {
  const tavily = createTavilyStub()
  const gemini = createGeminiStub()
  const telegram = new TelegramStub()
  let database: Database
  let queue: BullMqJobQueue
  let runner: INestApplicationContext
  let drop: () => Promise<void>
  let botId = ''
  let cipher: HybridSecretCipher

  beforeAll(async () => {
    await Promise.all([tavily.start(), gemini.start(), telegram.start()])
    const server = process.env['TEST_POSTGRES_URL'] ?? ''
    const admin = createDatabase(server)
    await admin.$executeRawUnsafe('drop database if exists runner_e2e with (force)')
    await admin.$executeRawUnsafe('create database runner_e2e')
    const url = new URL(server)
    url.pathname = '/runner_e2e'
    await migrateDatabase(url.toString())
    database = createDatabase(url.toString())
    drop = async () => {
      await database.$disconnect()
      await admin.$executeRawUnsafe('drop database runner_e2e with (force)')
      await admin.$disconnect()
    }
    const keys = generateSecretKeyPair('e2e')
    cipher = new HybridSecretCipher(keys.publicKey, keys.privateKey)
    const clock = { now: (): Date => now }
    queue = new BullMqJobQueue(process.env['TEST_REDIS_URL'] ?? '', 'e2e')
    runner = await createRunner(
      { logger: false },
      {
        database,
        queue,
        clock,
        cipher,
        runSettings: { pauseAfterFailures: 3 },
        runnerGroup: DEFAULT_RUNNER_GROUP,
        logger: createLogger({ service: 'runner', level: 'silent' }),
        tavilyApiUrl: tavily.url,
        gemini: { apiUrl: gemini.url, model: 'gemini-test', fallbackModel: undefined },
        telegramApiUrl: telegram.url
      }
    )
    // The bot of the owner's configuration, with its user's keys and its destination's token, as the API keeps them (records 0002, 0008)
    await database.user.create({ data: { id: ANN.id, language: 'uk', timeZone: 'Europe/Kyiv', createdAt: now } })
    await raiseLimits(database, ANN.id)
    botId = await createdBot(runner.get<Bots>(BOTS), ANN, {
      name: 'News',
      configuration: { ...ownerConfiguration, retention: { enabled: true, days: 1 } }
    })
    for (const [provider, key] of [
      ['tavily', `tvly-${'k'.repeat(32)}`],
      ['gemini', `AIza${'k'.repeat(35)}`]
    ] as const) {
      const sealed = cipher.encrypt(key, apiKeyPlace(ANN.id, provider))
      await database.userApiKey.create({
        data: {
          userId: ANN.id,
          provider,
          record: sealed,
          hint: key.slice(-4),
          keyId: 'e2e',
          createdAt: now,
          updatedAt: now
        }
      })
    }
    const record = cipher.encrypt(TOKEN, tokenPlace(botId, 'main'))
    await database.botSecret.create({
      data: { botId, destinationId: 'main', record, hint: '…Dsaw', keyId: 'e2e', createdAt: now, updatedAt: now }
    })
  })

  afterAll(async () => {
    await runner.close()
    await queue.close()
    await Promise.all([tavily.stop(), gemini.stop(), telegram.stop()])
    await drop()
  })

  /** The answers of the search and of the model for one run that finds one news item, published an hour before the moment `now`. */
  function queueRunReplies(): void {
    const published = new Date(now.getTime() - 3_600_000).toUTCString()
    tavily.queueReply(TavilyRoute.Search, {
      status: 200,
      body: {
        results: [
          {
            title: 'НБУ зберіг облікову ставку на рівні 15,5 %',
            url: 'https://www.epravda.com.ua/news/2026/12/12/nbu-rate-15-5/',
            content: 'Нацбанк залишив облікову ставку без змін.',
            published_date: published
          }
        ]
      }
    })
    for (let query = 1; query < 12; query += 1)
      tavily.queueReply(TavilyRoute.Search, { status: 200, body: { results: [] } })
    for (const answer of [
      { items: [{ ref: 'c1', verdict: 'keep', topicId: 'economy', partId: null, importance: 4, excludedGroup: null }] },
      { events: [{ refs: ['n1'], storedRef: null }] },
      { items: [{ ref: 'i1', emoji: '💵', numbers: ['15,5'], dates: [] }], summary: null },
      { text: 'Гарного вам дня' },
      {
        texts: [
          { ref: 't1', problems: [], corrected: null, ukrainian: true },
          { ref: 't2', problems: [], corrected: null, ukrainian: true }
        ]
      }
    ]) {
      gemini.queueReply(GeminiRoute.GenerateContent, geminiAnswer(answer))
    }
  }

  it("publishes a run's post to the bot's channel with its own token, and deletes it after the retention period", async () => {
    queueRunReplies()

    const started = await runner.get<Runs>(RUNS).runNow(ANN, botId)
    const runId = started.ok ? started.value.id : ''
    await eventually(async () => (await database.run.findUnique({ where: { id: runId } }))?.state === 'published')

    const sent = telegram.calls.filter((call) => call.method === 'sendMessage')
    expect(sent).toHaveLength(1)
    expect(sent[0]?.token).toBe(TOKEN)
    expect(sent[0]?.body).toMatchObject({ chat_id: '@owner_channel', parse_mode: 'HTML' })
    expect(String(sent[0]?.body['text'])).toContain('НБУ зберіг облікову ставку')

    now = new Date(now.getTime() + 2 * DAY)
    await queue.send(maintenanceQueue, { task: 'retention' }, { id: 'retention-e2e' })
    await eventually(async () => (await database.delivery.findFirst({ where: { runId } }))?.state === 'deleted')

    expect(telegram.calls.filter((call) => call.method === 'deleteMessage').map((call) => call.token)).toEqual([TOKEN])
  })

  it("writes the dates and times of a post in the time zone of the bot's own", async () => {
    // 03:30 UTC on Sunday the 20th is 05:30 on Sunday in Kyiv, but 22:30 on Saturday the 19th in New York
    now = new Date('2026-12-20T03:30:00Z')
    const newYorkBotId = await createdBot(runner.get<Bots>(BOTS), ANN, {
      name: 'News in New York',
      configuration: { ...ownerConfiguration, timeZone: 'America/New_York' }
    })
    const record = cipher.encrypt(NEW_YORK_TOKEN, tokenPlace(newYorkBotId, 'main'))
    await database.botSecret.create({
      data: {
        botId: newYorkBotId,
        destinationId: 'main',
        record,
        hint: '…Dsaw',
        keyId: 'e2e',
        createdAt: now,
        updatedAt: now
      }
    })
    queueRunReplies()

    const started = await runner.get<Runs>(RUNS).runNow(ANN, newYorkBotId)
    const runId = started.ok ? started.value.id : ''
    await eventually(async () => (await database.run.findUnique({ where: { id: runId } }))?.state === 'published')

    const sent = telegram.calls.filter((call) => call.token === NEW_YORK_TOKEN && call.method === 'sendMessage')
    expect(sent).toHaveLength(1)
    const text = String(sent[0]?.body['text'])
    // The day and the weekday of New York, and the time the item was published there (an hour before 22:30)
    expect(text).toContain('ГОЛОВНЕ ЗА 19 ГРУДНЯ')
    expect(text).toContain('Субота')
    expect(text).toContain('(21:30)')
    expect(text).not.toContain('20 ГРУДНЯ')
  })
})
