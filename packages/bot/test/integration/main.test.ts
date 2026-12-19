import { EventEmitter } from 'node:events'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { MongoClient } from 'mongodb'

import { run, startApplication, type HostProcess } from '../../src/main'
import { connectionString, workerDatabaseName } from './support/test-database'
import { LogLines } from '../support/log-lines'
import { TelegramMethod, TelegramStub } from '../support/stubs/telegram-stub'
import { validEnvironment } from '../support/valid-environment'

class FakeHost extends EventEmitter implements HostProcess {
  exitCode: number | undefined
  constructor(readonly env: Readonly<Record<string, string | undefined>>) {
    super()
  }
}

const ADMIN_TOKEN = validEnvironment['ADMIN_BOT_TOKEN'] ?? ''

describe('the composition root against the stub Telegram', () => {
  const telegram = new TelegramStub()
  let environment: Record<string, string>

  beforeAll(async () => {
    await telegram.start()
    const uri = new URL(connectionString())
    uri.pathname = `/${workerDatabaseName()}`
    uri.searchParams.set('directConnection', 'true')
    environment = { ...validEnvironment, TELEGRAM_API_URL: telegram.url, MONGODB_URI: uri.toString() }
  })
  afterEach(() => {
    telegram.clearRequests()
  })
  afterAll(() => telegram.stop())

  const polledFrom = (offset: number): Promise<unknown> =>
    telegram.waitForCall(
      (call) =>
        call.token === ADMIN_TOKEN &&
        call.method === TelegramMethod.GetUpdates &&
        Number(call.params['offset']) === offset
    )

  it('starts the admin bot polling for updates, reads a queued update and stops once', async () => {
    const out = new LogLines()
    const application = await startApplication(environment, out)
    await telegram.waitForCall((call) => call.token === ADMIN_TOKEN && call.method === TelegramMethod.GetUpdates)

    const updateId = telegram.queueUpdate(ADMIN_TOKEN, { message: { message_id: 1, chat: { id: 1, type: 'private' } } })
    await polledFrom(updateId + 1)

    await Promise.all([application.stop(), application.stop()])
    expect(out.messages()).toEqual(['started', 'admin bot polling', 'stopped'])
    expect(telegram.calls(TelegramMethod.GetMe).map((call) => call.token)).toEqual([ADMIN_TOKEN])
    expect(out.text.join('')).not.toContain(ADMIN_TOKEN)
    expect(out.text.join('')).not.toContain(validEnvironment['PUBLISHER_BOT_TOKEN'])
  })

  it('connects the store, prepares its indexes and closes it on stop', async () => {
    const application = await startApplication(environment, new LogLines())
    const db = new MongoClient(environment['MONGODB_URI'] ?? '', { directConnection: true })
    try {
      const indexes = await db.db().collection('search_runs').indexes()
      expect(indexes.map((index) => index.name)).toContain('unique_id')
      expect(await db.db().collection('news_items').indexes()).not.toHaveLength(1)
    } finally {
      await db.close()
      await application.stop()
    }
  })

  it('starts with a connection string that holds the options the driver no longer takes', async () => {
    const uri = `${environment['MONGODB_URI'] ?? ''}&useNewUrlParser=true&useUnifiedTopology=true`
    const application = await startApplication({ ...environment, MONGODB_URI: uri }, new LogLines())
    await application.stop()
  })

  it.each(['SIGTERM', 'SIGINT'])('stops cleanly on %s', async (signal) => {
    const out = new LogLines()
    const host = new FakeHost(environment)
    expect(await run(host, out)).toBeDefined()
    await telegram.waitForCall((call) => call.method === TelegramMethod.GetUpdates)

    const exited = new Promise<void>((resolve) => {
      const check = setInterval(() => {
        if (host.exitCode !== undefined) {
          clearInterval(check)
          resolve()
        }
      }, 5)
    })
    host.emit(signal)
    await exited
    expect(out.messages()).toEqual(['started', 'admin bot polling', 'stop signal received', 'stopped'])
    expect(host.exitCode).toBe(0)
    expect(host.listenerCount(signal)).toBe(0)
  })

  it('sets the listeners of both signals before it logs started', async () => {
    const out = new LogLines()
    const host = new FakeHost(environment)
    const setBeforeStarted: string[] = []
    host.on('newListener', (signal: string) => {
      if (!out.messages().includes('started')) setBeforeStarted.push(signal)
    })
    const application = await run(host, out)
    await application?.stop()
    expect(setBeforeStarted.sort()).toEqual(['SIGINT', 'SIGTERM'])
  })

  it('logs an error when Telegram refuses the admin bot, and still stops', async () => {
    telegram.failNext(TelegramMethod.GetMe, { error_code: 401, description: 'Unauthorized' })
    const out = new LogLines()
    const application = await startApplication(environment, out)
    await telegram.waitForCall((call) => call.method === TelegramMethod.GetMe)
    await new Promise((resolve) => setTimeout(resolve, 50))

    await application.stop()
    expect(out.lines.find((line) => line['msg'] === 'the admin bot stopped polling')).toMatchObject({ level: 50 })
    expect(out.messages().at(-1)).toBe('stopped')
    expect(out.text.join('')).not.toContain(ADMIN_TOKEN)
  })

  it('ends with exit code 1 and names the file and the field when an owner-edited file is invalid', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'news-bot-')), 'topics.json')
    writeFileSync(file, JSON.stringify({ topics: [{ id: 'economy', name: '' }] }))
    const out = new LogLines()
    const host = new FakeHost({ ...environment, TOPICS_FILE: file })
    expect(await run(host, out)).toBeUndefined()
    expect(host.exitCode).toBe(1)
    expect(out.lines[0]).toMatchObject({ level: 60, msg: 'the process could not start' })
    expect(out.text.join('')).toContain(`${file}: topics.0.name: must not be empty`)
    expect(telegram.calls(TelegramMethod.GetMe)).toEqual([])
  })
})
