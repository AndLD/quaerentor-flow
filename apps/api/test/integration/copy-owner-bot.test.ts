import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type Database } from '@quaerentor/modules/database'
import { generateSecretKeyPair } from '@quaerentor/modules/secrets'
import { TelegramStub } from '../../../../packages/modules/test/support/publishing/telegram-stub.js'
import { asProcess, copyOwnerBot } from '../../src/copy-owner-bot.js'
import { createTestDatabase } from './support/test-database.js'

// The command of task 16.10 as deploy/service/copy-bot.sh runs it: what it prints may be pasted into a chat, so no line of it holds a
// token, a key, a connection string or an email

const OWNER = '00000000-0000-4000-8000-0000000000aa'
const EXPORT = fileURLToPath(new URL('../../../../packages/modules/test/fixtures/legacy-export', import.meta.url))
const BOT_TOKEN = '555555555:AAcopyBotTokenOfTheTest000000000000'
const GEMINI_KEY = 'AIzaCopyKeyOfTheTest00000000000000000001'
const TAVILY_KEY = 'tvly-copykeyofthetest0000000000000'
const SECRETS = [
  BOT_TOKEN,
  'AAcopyBot',
  GEMINI_KEY,
  TAVILY_KEY,
  'AAtestPublisherToken',
  'AIzaTestKeyOfTheFixture',
  'tvly-testkey',
  'postgresql://',
  'owner@example.com'
]
const { publicKey } = generateSecretKeyPair('copy')
const answer = (result: unknown): { status: number; body: unknown } => ({ status: 200, body: { ok: true, result } })

describe('the command that copies the owner’s bot', () => {
  const telegram = new TelegramStub()
  const folder = mkdtempSync(join(tmpdir(), 'copy-command-'))
  const values = join(folder, 'values')
  let database: Database
  let url = ''
  let drop: () => Promise<void>

  beforeAll(async () => {
    await telegram.start()
    ;({ database, drop } = await createTestDatabase('copy_command'))
    const [named] = await database.$queryRaw<{ name: string }[]>`select current_database() as name`
    const server = new URL(process.env['TEST_POSTGRES_URL'] ?? '')
    server.pathname = `/${String(named?.name)}`
    url = server.toString()
    await database.user.create({
      data: { id: OWNER, email: 'owner@example.com', language: 'uk', timeZone: 'Europe/Kyiv', createdAt: new Date() }
    })
    // As a file written by hand may be: quotes and `export`
    writeFileSync(
      values,
      `COPY_TELEGRAM_CHANNEL=-1002000000000\nexport COPY_TELEGRAM_BOT_TOKEN="${BOT_TOKEN}"\nCOPY_GEMINI_API_KEY='${GEMINI_KEY}'\nCOPY_TAVILY_API_KEY=${TAVILY_KEY}\n`
    )
  })

  afterAll(async () => {
    await drop()
    await telegram.stop()
    rmSync(folder, { recursive: true, force: true })
  })

  const run = async (
    args: readonly string[] = [],
    environment: NodeJS.ProcessEnv = {}
  ): Promise<{ code: number; text: string }> => {
    const lines: string[] = []
    const output = {
      out: (line: string): number => lines.push(line),
      err: (line: string): number => lines.push(line)
    }
    const code = await copyOwnerBot(
      ['--from', EXPORT, '--copy', values, '--owner', OWNER, ...args],
      { DATABASE_URL: url, SECRETS_PUBLIC_KEY: publicKey, TELEGRAM_API_URL: telegram.url, ...environment },
      output
    )
    const text = lines.join('\n')
    for (const secret of SECRETS) expect(text).not.toContain(secret)
    return { code, text }
  }

  const answers = (): void => {
    telegram.queue(
      answer({ id: 555555555, username: 'copy_bot' }),
      answer({ id: -1002000000000, title: 'Test' }),
      answer({ id: -1003000000000, title: 'Real', username: 'owner_channel' }),
      answer({ status: 'administrator', can_post_messages: true, can_delete_messages: true })
    )
  }

  it('prints the channel of the copy in a dry run and writes nothing, then copies the bot with --apply', async () => {
    answers()
    const dryRun = await run()

    expect(dryRun.code).toBe(0)
    expect(dryRun.text).toContain('The copy posts to:    "Test" (private, id -1002000000000) with @copy_bot')
    expect(dryRun.text).toContain('0.1.0 goes on alone:  "Real" (@owner_channel, id -1003000000000)')
    expect(await database.bot.count()).toBe(0)

    answers()
    const applied = await run(['--apply'])

    expect(applied.code).toBe(0)
    expect(applied.text).toContain('(applied)')
    expect(await database.bot.count()).toBe(1)
  })

  it('cleans a refusal of Telegram, even one that repeats a token or an email', async () => {
    telegram.queue({
      status: 401,
      body: { ok: false, description: `Unauthorized ${BOT_TOKEN} owner@example.com` }
    })

    const { code, text } = await run()

    expect(code).toBe(1)
    expect(text).toContain('Unauthorized [redacted] [redacted]')
  })

  it('cleans the failure of a store that cannot be reached', async () => {
    answers()

    const { code, text } = await run([], { DATABASE_URL: 'postgresql://news:theStorePassword@127.0.0.1:1/news' })

    expect(code).toBe(1)
    expect(text).not.toContain('theStorePassword')
  })

  it('runs as a process only when started on its own file, and ends with the code of the command', async () => {
    const written: string[] = []
    const streams: Parameters<typeof asProcess>[2] = {
      stdout: { write: (text) => written.push(text) },
      stderr: { write: (text) => written.push(text) }
    }
    const entry = fileURLToPath(new URL('../../src/copy-owner-bot.ts', import.meta.url))

    await asProcess(['node'], {}, streams)
    expect(streams.exitCode).toBeUndefined()

    await asProcess(['node', entry, '--unknown'], {}, streams)
    expect(streams.exitCode).toBe(1)
    expect(written.join('')).toMatch(/An argument is unknown/)

    answers()
    await asProcess(
      ['node', entry, '--from', EXPORT, '--copy', values, '--owner', OWNER],
      { DATABASE_URL: url, SECRETS_PUBLIC_KEY: publicKey, TELEGRAM_API_URL: telegram.url },
      streams
    )
    expect(streams.exitCode).toBe(0)
    expect(written.join('')).toContain('nothing is written')
  })

  it.each([
    [['--unknown', BOT_TOKEN], {}, /An argument is unknown/],
    [[], { SECRETS_PUBLIC_KEY: '' }, /SECRETS_PUBLIC_KEY/],
    [[], { DATABASE_URL: 'not an address' }, /DATABASE_URL/]
  ])('ends with a problem it names, for %j %j', async (args, environment, said) => {
    const { code, text } = await run(args, environment)

    expect(code).toBe(1)
    expect(text).toMatch(said)
  })
})
