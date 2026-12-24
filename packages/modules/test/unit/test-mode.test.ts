import { HttpException } from '@nestjs/common'
import { failed, type Result, succeeded } from '@quaerentor/kernel'
import type { User } from '../../src/accounts/index.js'
import { createDatabase } from '../../src/database/index.js'
import { BOT_FAILURE, type StoredBot } from '../../src/bots/index.js'
import { RUN_FAILURE, type Runs, type StoredRun, type TestUsage } from '../../src/runs/index.js'
import type { TopicJudgement } from '../../src/test-mode/application/topic-judgements.js'
import { TEST_FAILURE, TEST_MODE, TestMode, TestModeModule, inRefusedRegion } from '../../src/test-mode/index.js'
import type { TestModeRepository } from '../../src/test-mode/application/test-mode-repository.js'
import { addressOf } from '../../src/http/index.js'
import { TestModeController } from '../../src/test-mode/interfaces/test-mode.controller.js'
import { TEST_POSTS, TestPosts } from '../../src/test-mode/application/test-posts.js'
import { sleepFor } from '../../src/publishing/index.js'
import { CHAT_WAIT_MS, SEND_TEST_POST, SendTestPost } from '../../src/test-mode/application/send-test-post.js'
import { TestPostsConsumer } from '../../src/test-mode/interfaces/test-posts.consumer.js'
import { TestModeRunnerModule } from '../../src/test-mode/index.js'
import { MessageNotSent, type NetworkPublisher, SEND_FAILURE } from '../../src/publishing/index.js'
import type { TestPostRecord, TestPostRepository } from '../../src/test-mode/application/test-mode-repository.js'
import type { ChatRepository, JoinedChat } from '../../src/service-bot/index.js'
import type { WrittenPost } from '../../src/writing/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { testPostQueue, testWaitQueue } from '@quaerentor/contracts'
import type { Notifier } from '@quaerentor/kernel'
import { TELL_WAITING, TellWaiting } from '../../src/test-mode/application/tell-waiting.js'
import { TestWaitsConsumer } from '../../src/test-mode/interfaces/test-waits.consumer.js'
import { MemoryRuns } from '../support/memory-runs.js'

const at = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => at }
const user = { id: 'ann', timeZone: 'Europe/Kyiv' } as User
const run = {
  id: 'r',
  botId: 'b',
  userId: 'ann',
  botVersion: 1,
  runnerGroup: 'default',
  trigger: 'test',
  state: 'queued',
  stages: {},
  createdAt: at,
  updatedAt: at
} as unknown as StoredRun

interface Fakes {
  outside: boolean | null
  room: boolean
  usage: TestUsage
  started: Awaited<ReturnType<Runs['test']>>
  closed: boolean
  /** What is known of the bot's topics; null while they are not judged. */
  judged: TopicJudgement | null
  /** The user's judgements of the last 24 hours. */
  judgements: number
  /** An admin put the user's bots on the service's keys (task 13.21). */
  onServiceKeys: boolean
}

const LIMITS = {
  perUser: 5,
  perUserADay: 3,
  serviceADay: 40,
  startedPerUserADay: 6,
  perAddressADay: 5,
  keptForNewcomers: 15,
  judgementsPerUserADay: 10,
  ideasPerUserADay: 10,
  ideasADay: 60,
  widerPerUser: 2,
  widerADay: 5,
  keptForTestsPercent: 30
}
const bot = {
  configuration: { topics: [], include: [], destinations: [], sources: { sources: [] } }
} as unknown as StoredBot

interface SetUp {
  mode: TestMode
  saved: boolean[]
  asked: () => boolean
  /** The address hashes the runs were started with. */
  addresses: (string | undefined)[]
  reported: number[]
}

const setUp = (fakes: Partial<Fakes> = {}): SetUp => {
  let waited = false
  const { outside = true, room = true, usage = { used: 1, today: 1, widerLeft: 0 }, started = succeeded(run) } = fakes
  const { closed = false, judgements = 0, onServiceKeys = false } = fakes
  let judged = fakes.judged ?? null
  const addresses: (string | undefined)[] = []
  const reported: number[] = []
  const saved: boolean[] = []
  let residence = outside
  const repository: TestModeRepository = {
    residenceOf: () => Promise.resolve(residence),
    saveResidence: (_userId, value) => {
      saved.push(value)
      residence = value
      return Promise.resolve()
    },
    isWaiting: () => Promise.resolve(false),
    wait: () => Promise.resolve(void (waited = true)),
    waitingSince: () => Promise.resolve([]),
    stopWaiting: () => Promise.resolve(),
    isClosed: () => Promise.resolve(closed),
    markSetup: () => Promise.resolve(),
    forgetAddressesBefore: () => Promise.resolve()
  }
  const mode = new TestMode(
    repository,
    {
      test: (_owner, _botId, addressHash) => {
        addresses.push(addressHash)
        return Promise.resolve(started)
      },
      testUsage: () => Promise.resolve(usage),
      testLimits: () => Promise.resolve(LIMITS)
    },
    { hasRoom: () => Promise.resolve(room) },
    { read: (_owner, botId) => Promise.resolve(botId === 'b' ? succeeded(bot) : failed(BOT_FAILURE.NotFound)) },
    {
      settingsOfRun: (_owner, botId) =>
        Promise.resolve(botId === 'b' ? succeeded({ bot, draft: false }) : failed(BOT_FAILURE.NotFound))
    },
    {
      find: () => Promise.resolve(judged),
      countSince: () => Promise.resolve(judgements),
      report: () => {
        reported.push(1)
        if (judged !== null) judged = { ...judged, reported: true }
        return Promise.resolve()
      }
    },
    (address) => `hash of ${address}`,
    clock,
    { isOn: () => Promise.resolve(onServiceKeys) }
  )
  return { mode, saved, asked: () => waited, addresses, reported }
}

describe('the countries where no test run is made', () => {
  it('are told by the time zones of the European Economic Area, Switzerland and the United Kingdom', () => {
    for (const zone of ['Europe/Berlin', 'Europe/London', 'Europe/Zurich', 'Atlantic/Reykjavik', 'Asia/Nicosia']) {
      expect([zone, inRefusedRegion(zone)]).toEqual([zone, true])
    }
    for (const zone of ['Europe/Kyiv', 'Europe/Istanbul', 'America/New_York', 'Asia/Tokyo', '']) {
      expect([zone, inRefusedRegion(zone)]).toEqual([zone, false])
    }
  })
})

describe('the test mode', () => {
  it('keeps a step of the first setup with its time', async () => {
    const controller = new TestModeController(setUp().mode, {} as unknown as TestPosts)

    expect(await controller.mark(user, { step: 'opened' })).toEqual({ marked: true })
  })

  it('tells what is left, when the limits open again and whether the service has room', async () => {
    const opens = new Date('2026-12-13T09:00:00Z')

    expect(await setUp({ outside: null }).mode.status(user)).toEqual({
      residence: 'unanswered',
      regionRefused: false,
      ready: true,
      wider: false,
      left: 4,
      leftToday: 2,
      waiting: false,
      closed: false,
      serviceKeys: false
    })
    const spent = setUp({
      outside: false,
      room: false,
      usage: { used: 9, today: 3, widerLeft: 0, userOpensAt: opens, serviceOpensAt: opens }
    })
    expect(await spent.mode.status({ ...user, timeZone: 'Europe/Paris' })).toEqual({
      residence: 'inside',
      regionRefused: true,
      ready: false,
      wider: false,
      left: 0,
      leftToday: 0,
      opensAt: opens.toISOString(),
      serviceOpensAt: opens.toISOString(),
      waiting: false,
      closed: false,
      serviceKeys: false
    })
  })

  it('starts a run for a user who lives outside, with a key with room, and refuses the others', async () => {
    const reason = async (fakes: Partial<Fakes>, zone = 'Europe/Kyiv', account = user): Promise<unknown> => {
      const result = await setUp(fakes).mode.start(account, 'b', zone, '203.0.113.7')
      return result.ok ? result.value.id : result.error.failure
    }

    expect(await reason({})).toBe('r')
    expect(await reason({ outside: null })).toBe(TEST_FAILURE.ResidenceNeeded)
    expect(await reason({ outside: false })).toBe(TEST_FAILURE.Region)
    expect(await reason({}, 'Europe/Berlin')).toBe(TEST_FAILURE.Region)
    expect(await reason({}, 'Europe/Kyiv', { ...user, timeZone: 'Europe/London' })).toBe(TEST_FAILURE.Region)
    expect(await reason({ room: false })).toBe(TEST_FAILURE.NoKeyRoom)
    expect(await reason({ started: failed({ failure: RUN_FAILURE.TestRunsUsed }) })).toBe(RUN_FAILURE.TestRunsUsed)
    expect(await reason({ closed: true })).toBe(TEST_FAILURE.Closed)
    // A wider run is asked for where a key of Tavily has room
    expect((await setUp({}).mode.start(user, 'b', 'Europe/Kyiv', undefined, true)).ok).toBe(true)
  })

  it('lets the countries stop no test run of a user an admin put on the service’s keys, and stops them again when it is off (13.21)', async () => {
    const reason = async (fakes: Partial<Fakes>, zone = 'Europe/Kyiv', account = user): Promise<unknown> => {
      const result = await setUp(fakes).mode.start(account, 'b', zone, '203.0.113.7')
      return result.ok ? result.value.id : result.error.failure
    }
    const london = { ...user, timeZone: 'Europe/London' }

    expect(await reason({ onServiceKeys: true, outside: false }, 'Europe/Berlin', london)).toBe('r')
    expect(await reason({ onServiceKeys: true, outside: null })).toBe('r')
    expect(await reason({ onServiceKeys: false, outside: false }, 'Europe/Berlin', london)).toBe(TEST_FAILURE.Region)
    expect(await reason({ onServiceKeys: false, outside: null })).toBe(TEST_FAILURE.ResidenceNeeded)
    // What the switch does not change: a key with room, and the admin's closing of the test mode
    expect(await reason({ onServiceKeys: true, room: false })).toBe(TEST_FAILURE.NoKeyRoom)
    expect(await reason({ onServiceKeys: true, closed: true })).toBe(TEST_FAILURE.Closed)
    expect(await reason({ onServiceKeys: true, started: failed({ failure: RUN_FAILURE.TestRunsUsed }) })).toBe(
      RUN_FAILURE.TestRunsUsed
    )
  })

  it('tells a user on the service’s keys that nothing of the countries is asked, and keeps what they answered', async () => {
    const on = await setUp({ onServiceKeys: true, outside: false }).mode.status({ ...user, timeZone: 'Europe/Paris' })

    expect(on).toMatchObject({ serviceKeys: true, residence: 'outside', regionRefused: false })
  })

  it("passes on a hash of the request's address, and none where there is no address", async () => {
    const { mode, addresses } = setUp()

    await mode.start(user, 'b', 'Europe/Kyiv', '203.0.113.7')
    await mode.start(user, 'b', 'Europe/Kyiv', undefined)

    expect(addresses).toEqual(['hash of 203.0.113.7', undefined])
  })

  it('counts an IPv6 address by its /64 network, as the sign-up does, and an IPv4 one as it is (I-167)', async () => {
    const { mode, addresses } = setUp()

    await mode.start(user, 'b', 'Europe/Kyiv', '2001:db8:1:2:aaaa:bbbb:cccc:dddd')
    await mode.start(user, 'b', 'Europe/Kyiv', '2001:DB8:1:2::1')
    await mode.start(user, 'b', 'Europe/Kyiv', '2001:db8:1:3::1')
    await mode.start(user, 'b', 'Europe/Kyiv', '::ffff:203.0.113.7')

    const [first, second, other, mapped] = addresses
    expect(first).toBe(second)
    expect(other).not.toBe(first)
    expect(first).toBe('hash of 2001:db8:1:2::/64')
    expect(mapped).toBe('hash of 203.0.113.7')
  })

  it('refuses a bot whose topics are refused, or are not judged when no judgement of the day is left', async () => {
    const reason = async (fakes: Partial<Fakes>, botId = 'b'): Promise<unknown> => {
      const result = await setUp(fakes).mode.start(user, botId, 'Europe/Kyiv', undefined)
      return result.ok ? result.value.id : result.error.failure
    }
    const refused = { refused: true, kind: 'fraud', topic: 'Scams', reported: false } as const
    const allowed = { refused: false, kind: null, topic: null, reported: false }

    expect(await reason({ judged: refused })).toBe(TEST_FAILURE.TopicRefused)
    expect(await reason({ judgements: 10 })).toBe(TEST_FAILURE.JudgementsUsed)
    expect(await reason({ judgements: 9 })).toBe('r')
    expect(await reason({ judged: allowed, judgements: 10 })).toBe('r')
    expect(await reason({}, 'other')).toBe(RUN_FAILURE.NotFound)
  })

  it("tells the refusal of a bot's topics, and keeps the user's report of a wrong one", async () => {
    const refused = { refused: true, kind: 'fraud', topic: 'Scams', reported: false } as const
    const { mode, reported } = setUp({ judged: refused })
    const refusal = { kind: 'fraud', topic: 'Scams' }

    expect(await mode.refusalOfBot(user, 'b')).toEqual(succeeded({ refusal: { ...refusal, reported: false } }))
    expect(await mode.report(user, 'b')).toEqual(succeeded({ refusal: { ...refusal, reported: true } }))
    expect(reported).toHaveLength(1)
    expect(await setUp().mode.refusalOfBot(user, 'b')).toEqual(succeeded({}))
    expect(await mode.refusalOfBot(user, 'other')).toEqual(failed(RUN_FAILURE.NotFound))
    expect(await mode.report(user, 'other')).toEqual(failed(RUN_FAILURE.NotFound))
  })
})

describe('the routes of the test mode', () => {
  const statusOf = async (failure: string): Promise<[number, unknown]> => {
    const controller = new TestModeController(
      {
        start: (): Promise<Result<StoredRun, never>> => Promise.resolve(failed({ failure }) as never)
      } as unknown as TestMode,
      {} as unknown as TestPosts
    )
    try {
      await controller.start(user, 'b', { timeZone: 'Europe/Kyiv' }, { headers: {}, socket: {} })
      return [200, undefined]
    } catch (error) {
      const http = error as HttpException
      return [http.getStatus(), (http.getResponse() as { code?: string }).code]
    }
  }

  it('answers each refusal with its status and code', async () => {
    expect(await statusOf(TEST_FAILURE.ResidenceNeeded)).toEqual([403, 'test_residence_needed'])
    expect(await statusOf(TEST_FAILURE.Region)).toEqual([403, 'test_region'])
    expect(await statusOf(TEST_FAILURE.NoKeyRoom)).toEqual([503, 'test_busy'])
    expect(await statusOf(RUN_FAILURE.TestServiceFull)).toEqual([503, 'test_busy'])
    expect(await statusOf(RUN_FAILURE.TestRunsUsed)).toEqual([429, 'test_runs_used'])
    expect(await statusOf(RUN_FAILURE.TestRunsToday)).toEqual([429, 'test_runs_today'])
    expect(await statusOf(RUN_FAILURE.TestAddressUsed)).toEqual([429, 'test_address_used'])
    expect(await statusOf(TEST_FAILURE.Closed)).toEqual([403, 'test_closed'])
    expect(await statusOf(TEST_FAILURE.TopicRefused)).toEqual([422, 'test_topic_refused'])
    expect(await statusOf(TEST_FAILURE.JudgementsUsed)).toEqual([429, 'test_judgements_used'])
    expect(await statusOf(RUN_FAILURE.Running)).toEqual([409, 'run_in_progress'])
    expect(await statusOf(RUN_FAILURE.Previewing)).toEqual([409, 'preview_in_progress'])
    expect(await statusOf(RUN_FAILURE.Blocked)).toEqual([409, 'bot_owner_blocked'])
    expect(await statusOf(RUN_FAILURE.Deleting)).toEqual([409, 'bot_owner_deleting'])
    expect((await statusOf(RUN_FAILURE.NotFound))[0]).toBe(404)
  })

  it("takes the address the edge saw, the last of the forwarded ones, or the connection's own", () => {
    const socket = { remoteAddress: '10.0.0.2' }

    expect(addressOf({ headers: { 'x-forwarded-for': '198.51.100.9, 203.0.113.7' }, socket })).toBe('203.0.113.7')
    expect(addressOf({ headers: { 'x-forwarded-for': ['198.51.100.9', '203.0.113.7'] }, socket })).toBe('203.0.113.7')
    expect(addressOf({ headers: {}, socket })).toBe('10.0.0.2')
    expect(addressOf({ headers: { 'x-forwarded-for': '' }, socket: {} })).toBeUndefined()
    // A request that reached the API without a proxy says nothing by its header
    expect(addressOf({ headers: { 'x-forwarded-for': '203.0.113.7' }, socket: { remoteAddress: '192.0.2.44' } })).toBe(
      '192.0.2.44'
    )
  })

  it("tells and reports the refusal of a bot's topics, and 404 for a bot that is not the user's", async () => {
    const refused = { refused: true, kind: 'fraud', topic: 'Scams', reported: false } as const
    const controller = new TestModeController(setUp({ judged: refused }).mode, {} as unknown as TestPosts)

    expect((await controller.refusalOfBot(user, 'b')).refusal?.reported).toBe(false)
    expect((await controller.report(user, 'b')).refusal?.reported).toBe(true)
    await expect(controller.refusalOfBot(user, 'other')).rejects.toThrow('No such bot')
    await expect(controller.report(user, 'other')).rejects.toThrow('No such bot')
  })

  it('reads and keeps the answer of where the user lives', async () => {
    const { mode, saved } = setUp({ outside: null })
    const controller = new TestModeController(mode, {} as unknown as TestPosts)

    expect((await controller.status(user)).residence).toBe('unanswered')
    expect((await controller.answer(user, { outside: true })).residence).toBe('outside')
    expect(saved).toEqual([true])
  })

  it('keeps that a user waits to be told', async () => {
    const { mode, asked } = setUp()

    await new TestModeController(mode, {} as unknown as TestPosts).wait(user)

    expect(asked()).toBe(true)
  })

  it('answers a started run as the runs do', async () => {
    const { mode } = setUp({ started: succeeded({ ...run, id: 'started' }) })

    expect(
      await new TestModeController(mode, {} as unknown as TestPosts).start(
        user,
        'b',
        { timeZone: 'Europe/Kyiv' },
        { headers: {}, socket: {} }
      )
    ).toMatchObject({
      id: 'started',
      trigger: 'test'
    })
  })

  it('is made from the services of the process', () => {
    const providers = Reflect.getMetadata('providers', TestModeModule) as {
      provide: symbol
      useFactory: (...args: unknown[]) => unknown
    }[]
    const factory = providers.find(({ provide }) => provide === TEST_MODE)?.useFactory as (
      ...args: unknown[]
    ) => unknown
    const runs = new MemoryRuns()

    const database = createDatabase('postgresql://nobody@localhost:9/none')

    expect(factory(database, runs, {}, { hashAddress: (address: string) => address }, clock)).toBeInstanceOf(TestMode)
  })
})

const chat: JoinedChat = { userId: 'ann', chatId: '42', name: '@ann', joinedAt: at }
const post: WrittenPost = {
  runId: 'r',
  destinationId: 'test-post',
  botId: 'b',
  blocks: [
    { kind: 'lines', lines: ['<b>Highlights</b>'] },
    { kind: 'lines', lines: ['x'.repeat(4090)] }
  ],
  media: { kind: 'photo', url: 'https://example.com/p.jpg' },
  createdAt: at
} as unknown as WrittenPost

class MemorySends implements TestPostRepository {
  record: TestPostRecord | null = null
  messages = 0
  closed = false

  isClosed(): Promise<boolean> {
    return Promise.resolve(this.closed)
  }

  sendOf(): Promise<TestPostRecord | null> {
    return Promise.resolve(this.record)
  }

  claimSend(_runId: string, when: Date, joinedAt: Date): Promise<number | null> {
    const taken = this.record !== null && this.record.state !== 'failed' && this.record.at >= joinedAt
    if (taken) return Promise.resolve(null)
    this.record = { state: 'sending', at: when }
    return Promise.resolve(this.messages)
  }

  sentUpTo(_runId: string, messages: number): Promise<void> {
    this.messages = messages
    return Promise.resolve()
  }

  finishSend(_runId: string, state: TestPostRecord['state'], when: Date): Promise<void> {
    this.record = { state, at: when }
    return Promise.resolve()
  }
}

describe("the post of a test run in the user's private chat", () => {
  const previewed = { ...run, state: 'previewed' } as StoredRun
  const lines: string[] = []
  const log = {
    debug: () => undefined,
    info: () => undefined,
    error: () => undefined,
    warn: () => void lines.push('w')
  }

  const sender = (
    repository: MemorySends,
    publisher: Partial<NetworkPublisher>,
    options: { token?: string; joined?: JoinedChat | null; found?: StoredRun; posts?: WrittenPost[] } = {}
  ): { send: SendTestPost; waits: number[]; left: string[] } => {
    const { token = 't', joined = chat, found = previewed, posts = [post] } = options
    const waits: number[] = []
    const left: string[] = []
    const chats: Pick<ChatRepository, 'chatOfUser' | 'leaveOfTelegram'> = {
      chatOfUser: () => Promise.resolve(joined),
      leaveOfTelegram: (chatId) => {
        left.push(chatId)
        return Promise.resolve(true)
      }
    }
    const send = new SendTestPost(
      repository,
      { find: () => Promise.resolve(found) },
      { postsOf: () => Promise.resolve(posts) },
      chats,
      publisher as NetworkPublisher,
      token,
      clock,
      log,
      (ms) => Promise.resolve(void waits.push(ms))
    )
    return { send, waits, left }
  }

  it('is sent message by message to the joined chat, a second apart, and once', async () => {
    const repository = new MemorySends()
    const sent: [string, string][] = []
    const { send, waits } = sender(repository, {
      send: (_token, to, message) => {
        sent.push([to, message.kind])
        return Promise.resolve(sent.length)
      }
    })

    await send.handle('r')
    await send.handle('r')

    expect(sent).toEqual([
      ['42', 'photo'],
      ['42', 'text'],
      ['42', 'text']
    ])
    expect(waits).toEqual([CHAT_WAIT_MS, CHAT_WAIT_MS])
    expect(repository.record?.state).toBe('sent')
  })

  it('waits as long as Telegram asks and tries the message again', async () => {
    const repository = new MemorySends()
    let tries = 0
    const { send, waits } = sender(
      repository,
      {
        send: () => {
          tries += 1
          return tries === 1
            ? Promise.reject(new MessageNotSent(SEND_FAILURE.Passing, 'slow down', 7000))
            : Promise.resolve(tries)
        }
      },
      { posts: [{ ...post, media: undefined, blocks: [post.blocks[0]] } as unknown as WrittenPost] }
    )

    await send.handle('r')

    expect(waits).toEqual([7000])
    expect(repository.record?.state).toBe('sent')
  })

  it('leaves the chat of a person who blocked the bot, and marks a post that did not go out', async () => {
    const repository = new MemorySends()
    const blocked = new MessageNotSent(SEND_FAILURE.Lasting, 'Forbidden t', undefined, true, true)
    const { send, left } = sender(repository, { send: () => Promise.reject(blocked) })

    await send.handle('r')

    expect(left).toEqual(['42'])
    expect(repository.record?.state).toBe('failed')
    expect(lines).toEqual(['w'])
  })

  it('keeps the chat when the failure is not a block', async () => {
    const repository = new MemorySends()
    const passing = new MessageNotSent(SEND_FAILURE.Passing, 'busy')
    const { send, left, waits } = sender(repository, { send: () => Promise.reject(passing) })

    await send.handle('r')

    expect(left).toEqual([])
    expect(waits).toEqual([CHAT_WAIT_MS, CHAT_WAIT_MS])
    expect(repository.record?.state).toBe('failed')
  })

  it('sends only the messages the chat has not got when the sending is asked for again', async () => {
    const repository = new MemorySends()
    const sent: string[] = []
    let down = true
    const { send } = sender(repository, {
      send: (_token, _to, message) => {
        if (down && sent.length === 2) return Promise.reject(new MessageNotSent(SEND_FAILURE.Lasting, 'no'))
        sent.push(message.kind)
        return Promise.resolve(sent.length)
      }
    })

    await send.handle('r')
    expect(repository.record?.state).toBe('failed')
    down = false
    await send.handle('r')

    expect(sent).toEqual(['photo', 'text', 'text'])
    expect(repository.record?.state).toBe('sent')
  })

  it('does not wait out a wait longer than half a minute', async () => {
    const repository = new MemorySends()
    const flooded = new MessageNotSent(SEND_FAILURE.Passing, 'slow down', 600_000)
    const { send, waits } = sender(repository, { send: () => Promise.reject(flooded) })

    await send.handle('r')

    expect(waits).toEqual([])
    expect(repository.record?.state).toBe('failed')
  })

  it('does nothing without a token, a joined chat, a previewed test run or a post', async () => {
    const publisher = { send: () => Promise.reject(new Error('not to be asked')) }
    for (const options of [
      { token: '' },
      { joined: null },
      { found: { ...previewed, state: 'queued' } as StoredRun },
      { found: { ...previewed, trigger: 'preview' } as StoredRun },
      { posts: [] }
    ]) {
      const repository = new MemorySends()
      await sender(repository, publisher, options).send.handle('r')
      expect([options, repository.record]).toEqual([options, null])
    }
  })

  const requests = (
    repository: MemorySends,
    found: StoredRun | null = previewed,
    joined: JoinedChat | null = chat
  ): { posts: TestPosts; queued: string[] } => {
    const queued: string[] = []
    const posts = new TestPosts(
      repository,
      {
        ofBot: () => Promise.resolve(found),
        sendTestPost: (one) => Promise.resolve(void queued.push(one.id))
      },
      { chatOfUser: () => Promise.resolve(joined) }
    )
    return { posts, queued }
  }

  it('tells the page what became of it, and only of a sending to the chat joined now', async () => {
    const repository = new MemorySends()
    const { posts } = requests(repository)

    expect(await posts.status(user, 'b', 'r')).toEqual({ ok: true, value: { chatJoined: true } })
    repository.record = { state: 'sent', at }
    expect(await posts.status(user, 'b', 'r')).toEqual({
      ok: true,
      value: { chatJoined: true, sent: { state: 'sent', at: at.toISOString() } }
    })
    repository.record = { state: 'sent', at: new Date(at.getTime() - 1) }
    expect(await posts.status(user, 'b', 'r')).toEqual({ ok: true, value: { chatJoined: true } })
    expect(await requests(repository, previewed, null).posts.status(user, 'b', 'r')).toMatchObject({
      value: { chatJoined: false, sent: { state: 'sent' } }
    })
    expect(await requests(repository, null).posts.status(user, 'b', 'r')).toEqual({ ok: false, error: 'not-found' })
  })

  it('queues the post that is ready, and refuses one without a chat or a post', async () => {
    const repository = new MemorySends()
    const ready = requests(repository)

    expect(await ready.posts.send(user, 'b', 'r')).toEqual({ ok: true, value: true })
    expect(ready.queued).toEqual(['r'])
    expect(await requests(repository, previewed, null).posts.send(user, 'b', 'r')).toEqual({
      ok: false,
      error: 'no-chat'
    })
    const running = { ...previewed, state: 'writing' } as StoredRun
    expect(await requests(repository, running).posts.send(user, 'b', 'r')).toEqual({ ok: false, error: 'not-found' })
    const preview = { ...previewed, trigger: 'preview' } as StoredRun
    expect(await requests(repository, preview).posts.send(user, 'b', 'r')).toEqual({ ok: false, error: 'not-found' })
  })

  it('answers each refusal of the routes, and queues', async () => {
    const controller = (joined: JoinedChat | null, found: StoredRun | null = previewed): TestModeController =>
      new TestModeController({} as unknown as TestMode, requests(new MemorySends(), found, joined).posts)

    expect(await controller(chat).postStatus(user, 'b', 'r')).toEqual({ chatJoined: true })
    expect(await controller(chat).send(user, 'b', 'r')).toEqual({ queued: true })
    await expect(controller(null).send(user, 'b', 'r')).rejects.toMatchObject({
      response: { code: 'telegram_not_joined' }
    })
    await expect(controller(chat, null).postStatus(user, 'b', 'r')).rejects.toMatchObject({ status: 404 })
  })

  it('is consumed by the runner from the queue of its group, and made from the services', async () => {
    const queue = new InMemoryJobQueue()
    const handled: string[] = []
    await new TestPostsConsumer(
      queue,
      { handle: (id: string) => Promise.resolve(void handled.push(id)) } as unknown as SendTestPost,
      'default'
    ).onApplicationBootstrap()
    await queue.send(testPostQueue('default'), { runId: '00000000-0000-4000-8000-000000000001' }, { id: 'j' })
    await queue.runPending()

    expect(handled).toEqual(['00000000-0000-4000-8000-000000000001'])
    const factoryOf = (module: object, token: symbol): ((...args: unknown[]) => unknown) =>
      (
        Reflect.getMetadata('providers', module) as { provide: symbol; useFactory: (...args: unknown[]) => unknown }[]
      ).find(({ provide }) => provide === token)?.useFactory as (...args: unknown[]) => unknown
    const database = createDatabase('postgresql://nobody@localhost:9/none')
    const settings = { apiUrl: 'http://localhost:9', token: '', polls: false, siteUrl: '' }
    expect(factoryOf(TestModeModule, TEST_POSTS)(database, {})).toBeInstanceOf(TestPosts)
    expect(factoryOf(TestModeRunnerModule, SEND_TEST_POST)(database, {}, {}, settings, clock, log)).toBeInstanceOf(
      SendTestPost
    )
  })
})

describe('the wait between two messages', () => {
  it('is a wait', async () => {
    await expect(sleepFor(0)).resolves.toBeUndefined()
  })
})

describe('the telling of who waits for a test', () => {
  const setUpTelling = (
    options: { room?: boolean; usages?: Record<string, TestUsage> } = {}
  ): { tell: TellWaiting; told: string[]; stopped: string[]; queue: InMemoryJobQueue } => {
    const told: string[] = []
    const stopped: string[] = []
    const queue = new InMemoryJobQueue()
    const usages = options.usages ?? { ann: { used: 1, today: 1, widerLeft: 0 } }
    const tell = new TellWaiting(
      {
        waitingSince: (before) =>
          Promise.resolve(
            Object.keys(usages).map((userId) => ({ userId, askedAt: new Date(before.getTime() - 1000) }))
          ),
        stopWaiting: (userId: string) => Promise.resolve(void stopped.push(userId)),
        residenceOf: (userId: string) => Promise.resolve(userId !== 'ulf'),
        isClosed: (userId: string) => Promise.resolve(userId === 'cleo'),
        forgetAddressesBefore: () => Promise.resolve()
      },
      {
        testUsage: (userId: string) => Promise.resolve(usages[userId] ?? { used: 0, today: 0, widerLeft: 0 }),
        testLimits: () => Promise.resolve(LIMITS)
      },
      { hasRoom: () => Promise.resolve(options.room ?? true) },
      { tell: (userId: string) => Promise.resolve(void told.push(userId)) } as unknown as Notifier,
      queue,
      clock
    )
    return { tell, told, stopped, queue }
  }

  it('tells who has a test left, once, and drops who has none left without a word', async () => {
    const { tell, told, stopped } = setUpTelling({
      usages: {
        ann: { used: 1, today: 1, widerLeft: 0 },
        bob: { used: 5, today: 0, widerLeft: 0 },
        ulf: { used: 0, today: 0, widerLeft: 0 },
        eve: { used: 2, today: 3, widerLeft: 0, userOpensAt: new Date() }
      }
    })

    await tell.look()

    expect(told).toEqual(['ann'])
    expect(stopped).toEqual(['ann', 'bob', 'ulf'])
  })

  it('tells ten in one look, past those who must wait for their own day', async () => {
    const waiting = { used: 1, today: 3, widerLeft: 0, userOpensAt: new Date() }
    const usages = Object.fromEntries(
      Array.from({ length: 25 }, (_, place) => [
        `u${String(place)}`,
        place < 12 ? waiting : { used: 0, today: 0, widerLeft: 0 }
      ])
    )
    const { tell, told } = setUpTelling({ usages })

    await tell.look()

    expect(told).toHaveLength(10)
    expect(told[0]).toBe('u12')
  })

  it('tells no one while no key has room or the service’s runs of the day are used up', async () => {
    const noRoom = setUpTelling({ room: false })
    await noRoom.tell.look()
    const full = setUpTelling({ usages: { ann: { used: 0, today: 0, widerLeft: 0, serviceOpensAt: new Date() } } })
    await full.tell.look()

    expect([noRoom.told, full.told, noRoom.stopped, full.stopped]).toEqual([[], [], [], []])
  })

  it('is scheduled and consumed by the runner, and made from the services', async () => {
    const { tell, queue, told } = setUpTelling()
    await new TestWaitsConsumer(queue, tell).onApplicationBootstrap()
    await queue.send(testWaitQueue, { task: 'look' }, { id: 'w' })
    await queue.runPending()

    expect(await queue.scheduleIds(testWaitQueue)).toEqual(['look'])
    expect(told).toEqual(['ann'])
    const factory = (
      Reflect.getMetadata('providers', TestModeRunnerModule) as {
        provide: symbol
        useFactory: (...args: unknown[]) => unknown
      }[]
    ).find(({ provide }) => provide === TELL_WAITING)?.useFactory as (...args: unknown[]) => unknown
    const database = createDatabase('postgresql://nobody@localhost:9/none')
    expect(factory(database, {}, {}, queue, clock)).toBeInstanceOf(TellWaiting)
  })
})
