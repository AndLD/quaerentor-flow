import { aFilledFixedItem } from '../../support/writing/builders/fixed-item.js'
import { MemoryFixedItemRecords } from '../../support/writing/fakes/memory-fixed-item-records.js'
import type { Notifications } from '../../../src/notifications/index.js'
import { jest } from '@jest/globals'
import { ONE_JOB_A_STAGE } from '../../support/stage-concurrency.js'
import { MAINTENANCE_TASK, maintenanceQueue, PUBLISHING_ACTION, stageQueue } from '@quaerentor/contracts'
import {
  AT_STOP,
  PassingFailure,
  type PostBlock,
  PostBlockKind,
  RUN_STATE,
  STAGE,
  STAGE_STATE,
  NOTIFICATION_KIND
} from '@quaerentor/kernel'
import { BotSchedules } from '../../../src/bots/application/bot-schedules.js'
import { BotSecrets, Bots, tokenPlace } from '../../../src/bots/index.js'
import { createLogger } from '../../../src/logging/index.js'
import type { Delivery, DeliveryRepository } from '../../../src/publishing/application/delivery-repository.js'
import {
  MessageNotSent,
  SEND_FAILURE,
  type SendFailure
} from '../../../src/publishing/application/network-publisher.js'
import { Publications } from '../../../src/publishing/application/publications.js'
import type { EraseOutcome, RunEraser } from '../../../src/publishing/application/run-eraser.js'
import { ANSWER_KIND, ANSWER_OUTCOME } from '../../../src/publishing/application/action-answers.js'
import { PublishingStage } from '../../../src/publishing/application/publishing-stage.js'
import { RunReports } from '../../../src/publishing/application/run-reports.js'
import type { DeliveryMessage } from '../../../src/publishing/domain/delivery.js'
import { PublicationsController } from '../../../src/publishing/interfaces/publications.controller.js'
import { PublishingStageConsumer } from '../../../src/publishing/interfaces/publishing-stage.consumer.js'
import { RunReportsController } from '../../../src/publishing/interfaces/run-reports.controller.js'
import { type CandidateRecord, Runs } from '../../../src/runs/index.js'
import { Writings } from '../../../src/writing/application/writings.js'
import type { WrittenPost, WrittenPostRepository } from '../../../src/writing/application/written-post.js'
import { FakeCipher } from '../../support/fake-cipher.js'
import { FakeRewriter } from '../../support/publishing/fake-rewriter.js'
import { MemoryBots } from '../../support/memory-bots.js'
import { MemoryRuns, RecordingQueue } from '../../support/memory-runs.js'
import { MemoryTokens } from '../../support/memory-tokens.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { MemoryRequestSecrets } from '../../support/memory-request-secrets.js'
import { largeLimits } from '../../support/plans/no-limits.js'
import { RecordingNotifier } from '../../support/notifications/memory-notifications.js'
import { FakeDigestOutlet } from '../../support/publishing/fake-digest-outlet.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  access: 'active' as const,
  googleOff: false,
  onboardingDone: false,
  tourDone: false,
  eraseAt: null,
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
let now = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => now }
const log = createLogger({ service: 'runner', level: 'silent' })
const DAY = 24 * 60 * 60 * 1000

/** The network in memory: each message sent gets the next id, unless a failure is scripted for its call. */
class FakeNetwork {
  readonly sent: { token: string; chat: string; message: DeliveryMessage }[] = []
  readonly deleted: number[] = []
  readonly failures: (SendFailure | null)[] = []
  /** The channels whose messages cannot be deleted. */
  readonly refusesIn = new Set<string>()
  /** Whether the messages cannot be deleted. */
  refusesDeleting = false
  /** Whether a refusal is of the bot's token or of its rights in the channel. */
  accessLost = false
  /** A passing failure (a limit of requests) of the next deletion. */
  passingOnDelete = false
  private nextId = 1

  send(token: string, chat: string, message: DeliveryMessage): Promise<number> {
    const failure = this.failures.shift() ?? null
    if (failure !== null)
      return Promise.reject(new MessageNotSent(failure, `refused with ${TOKEN}`, 1000, this.accessLost))
    this.sent.push({ token, chat, message })
    return Promise.resolve(this.nextId++)
  }

  delete(_token: string, chat: string, id: number): Promise<void> {
    if (this.refusesIn.has(chat)) return Promise.reject(new MessageNotSent(SEND_FAILURE.Lasting, `refused ${TOKEN}`))
    if (this.passingOnDelete)
      return Promise.reject(new MessageNotSent(SEND_FAILURE.Passing, `limit with ${TOKEN}`, 2000))
    if (this.refusesDeleting) return Promise.reject(new MessageNotSent(SEND_FAILURE.Lasting, `refused with ${TOKEN}`))
    this.deleted.push(id)
    return Promise.resolve()
  }
}

/** The store of what a run left, which deletes nothing but says what it was asked. */
class FakeEraser implements RunEraser {
  readonly erased: { runId: string; minKeptRuns: number }[] = []
  outcome: EraseOutcome = {
    erased: { posts: 1, deliveries: 1, fixedItems: 0, items: 2, candidates: 5, outlets: { removed: 1, kept: 0 } },
    left: []
  }

  /** Whether a run of the bot works. */
  working = false

  /** The cutoffs of the passes that emptied the posts of the previews, and how many posts each emptied. */
  readonly emptied: { before: Date; at: Date }[] = []
  emptiedPosts = 0
  refusesEmptying = false

  read(): Promise<null> {
    return Promise.resolve(null)
  }

  busy(): Promise<boolean> {
    return Promise.resolve(this.working)
  }

  emptyUnpublishedBefore(before: Date, at: Date): Promise<number> {
    if (this.refusesEmptying) return Promise.reject(new Error('the store is down'))
    this.emptied.push({ before, at })
    return Promise.resolve(this.emptiedPosts)
  }

  erase(runId: string, minKeptRuns: number): Promise<EraseOutcome> {
    this.erased.push({ runId, minKeptRuns })
    return Promise.resolve(this.outcome)
  }
}

/** The deliveries in memory. */
class MemoryDeliveries implements DeliveryRepository {
  readonly rows = new Map<string, Delivery>()

  open(delivery: Omit<Delivery, 'state'>): Promise<Delivery> {
    const key = `${delivery.runId}/${delivery.destinationId}`
    const known = this.rows.get(key) ?? { ...delivery, state: 'pending' }
    this.rows.set(key, known)
    return Promise.resolve(known)
  }

  save(delivery: Delivery): Promise<void> {
    this.rows.set(`${delivery.runId}/${delivery.destinationId}`, delivery)
    return Promise.resolve()
  }

  discard(runId: string): Promise<void> {
    for (const [key, delivery] of this.rows) if (delivery.runId === runId) this.rows.delete(key)
    return Promise.resolve()
  }

  ofRun(runId: string): Promise<Delivery[]> {
    return Promise.resolve([...this.rows.values()].filter((delivery) => delivery.runId === runId))
  }

  outBefore(botId: string, before: Date): Promise<Delivery[]> {
    return Promise.resolve(
      [...this.rows.values()].filter(
        (delivery) =>
          delivery.botId === botId &&
          ['delivered', 'partly'].includes(delivery.state) &&
          delivery.deliveredAt !== undefined &&
          delivery.deliveredAt < before
      )
    )
  }
}

class MemoryPosts implements WrittenPostRepository {
  readonly posts: WrittenPost[] = []

  replace(runId: string, posts: readonly WrittenPost[]): Promise<void> {
    const others = this.posts.filter((post) => post.runId !== runId)
    this.posts.splice(0, this.posts.length, ...others, ...posts)
    return Promise.resolve()
  }

  save(post: WrittenPost): Promise<void> {
    this.posts.push(post)
    return Promise.resolve()
  }

  editBlocks(runId: string, destinationId: string, blocks: readonly PostBlock[]): Promise<void> {
    for (const [index, post] of this.posts.entries()) {
      if (post.runId === runId && post.destinationId === destinationId) this.posts[index] = { ...post, blocks }
    }
    return Promise.resolve()
  }

  ofRun(runId: string): Promise<WrittenPost[]> {
    return Promise.resolve(this.posts.filter((post) => post.runId === runId))
  }

  lastGeneratedTexts(): Promise<string[]> {
    return Promise.resolve([])
  }
}

let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

interface SetUp {
  records: MemoryFixedItemRecords
  posts: MemoryPosts
  rewriter: FakeRewriter
  bots: Bots
  stage: PublishingStage
  runs: Runs
  memory: MemoryRuns
  runId: string
  network: FakeNetwork
  deliveries: MemoryDeliveries
  eraser: FakeEraser
  queue: RecordingQueue
  publications: Publications
  reports: RunReports
  notifier: RecordingNotifier
  /** The bots that the bots library was asked to let follow, after a clearing took the sites of a run away (I-203). */
  followed: string[]
}

/** A run of Ann's bot whose writing ended with a post with media for its destination, at the publishing stage over memory. */
async function setUp(
  options: {
    token?: boolean
    retentionDays?: number
    second?: boolean
    secondMode?: 'test' | 'off'
    followRefuses?: boolean
  } = {}
): Promise<SetUp> {
  const queue = new RecordingQueue()
  const bots = new Bots(new MemoryBots(), new BotSchedules(queue), clock, () => BOT_ID, largeLimits())
  const retention = { enabled: options.retentionDays !== undefined, days: options.retentionDays ?? 3 }
  const [main] = ownerConfiguration.destinations
  const ids = options.second === true ? ['main', 'second'] : ['main']
  const destinations =
    main === undefined
      ? []
      : ids.map((id) => ({
          ...main,
          id,
          channel: id === 'main' ? main.channel : '@second_channel',
          mode: id === 'main' ? main.mode : (options.secondMode ?? main.mode)
        }))
  await bots.create(ANN, { name: 'News', configuration: { ...ownerConfiguration, destinations, retention } })
  const memory = new MemoryRuns()
  const runs = new Runs(
    memory,
    bots,
    queue,
    clock,
    newId,
    { pauseAfterFailures: 3 },
    largeLimits({ runsPer24Hours: 50 }),
    new RecordingNotifier()
  )
  const started = await runs.runNow(ANN, BOT_ID)
  const runId = started.ok ? started.value.id : ''
  for (const stage of [STAGE.Search, STAGE.Writing] as const) {
    await runs.begin(runId, stage)
    await runs.complete(runId, stage)
  }
  const posts = new MemoryPosts()
  const tokens = new MemoryTokens()
  for (const destinationId of ids) {
    await posts.save({
      runId,
      destinationId,
      botId: BOT_ID,
      blocks: [{ kind: PostBlockKind.Lines, lines: ['<b>Новини</b>', 'Перша'] }],
      media: { kind: 'photo', url: 'https://example.com/a.jpg' },
      createdAt: now
    })
    if (options.token !== false) {
      const record = new FakeCipher().encrypt(TOKEN, tokenPlace(BOT_ID, destinationId))
      await tokens.save({ botId: BOT_ID, destinationId, record, hint: '…saw', keyId: 'k', at: now })
    }
  }
  const network = new FakeNetwork()
  const deliveries = new MemoryDeliveries()
  const secrets = new BotSecrets(tokens, new MemoryRequestSecrets(), new FakeCipher())
  const eraser = new FakeEraser()
  const followed: string[] = []
  const follower = {
    follow: (botId: string): Promise<void> => {
      followed.push(botId)
      return options.followRefuses === true ? Promise.reject(new Error('the library is down')) : Promise.resolve()
    }
  }
  const notifier = new RecordingNotifier()
  const rewriter = new FakeRewriter(async () => {
    const bot = await bots.read(ANN, BOT_ID)
    if (!bot.ok) throw new Error('no bot')
    return bot.value.version
  })
  const stage = new PublishingStage(
    runs,
    bots,
    secrets,
    new Writings(posts, new MemoryFixedItemRecords()),
    deliveries,
    network,
    queue,
    clock,
    log,
    eraser,
    notifier,
    rewriter,
    new FakeDigestOutlet(),
    follower
  )
  const publications = new Publications(runs, queue, clock)
  const records = new MemoryFixedItemRecords()
  const reports = new RunReports(runs, bots, new Writings(posts, records), deliveries)
  return {
    records,
    posts,
    rewriter,
    bots,
    stage,
    runs,
    memory,
    runId,
    network,
    deliveries,
    eraser,
    queue,
    publications,
    reports,
    notifier,
    followed
  }
}

const stateOf = (memory: MemoryRuns, runId: string): string | undefined => memory.runs.get(runId)?.state
const MINUTE = 60_000
/** The jobs that send the rest of a post later. */
const restsOf = (queue: RecordingQueue): RecordingQueue['sent'] =>
  queue.sent.filter(({ id }) => id.includes(PUBLISHING_ACTION.SendRest))

const noOldNotifications = { deleteOld: () => Promise.resolve(0) } as unknown as Notifications
const noSignUps = { run: () => Promise.resolve() }
const noMaintenance = { settle: () => Promise.resolve() } as never

describe('the publishing stage', () => {
  it("publishes the media, then the text, to the destination's channel with the bot's own token, and posts once for a job delivered twice", async () => {
    const { stage, memory, runId, network, deliveries } = await setUp()

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(network.sent.map(({ token, chat, message }) => [token, chat, message.kind])).toEqual([
      [TOKEN, '@owner_channel', 'photo'],
      [TOKEN, '@owner_channel', 'text']
    ])
    expect(stateOf(memory, runId)).toBe(RUN_STATE.Published)
    expect([...deliveries.rows.values()][0]).toMatchObject({
      state: 'delivered',
      deliveredAt: now,
      messages: [{ id: 1 }, { id: 2 }]
    })
  })

  it('keeps the id of each message sent, and a try after a passing failure sends only the rest', async () => {
    const { stage, memory, runId, network, deliveries } = await setUp()
    network.failures.push(null, SEND_FAILURE.Passing)

    await expect(stage.handle(runId, PUBLISHING_ACTION.Publish, false)).rejects.toThrow(PassingFailure)
    const stored = [...deliveries.rows.values()][0]
    expect(stored).toMatchObject({ state: 'partly', messages: [{ id: 1 }, { kind: 'text' }] })
    expect(stored?.error).not.toContain(TOKEN)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(network.sent).toHaveLength(2)
    expect(stateOf(memory, runId)).toBe(RUN_STATE.Published)
  })

  it('stops at a message that got no answer in time, and sends what comes after it only for a resend', async () => {
    const { stage, memory, runId, network, deliveries, queue } = await setUp()
    network.failures.push(SEND_FAILURE.Unanswered)

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(network.sent).toHaveLength(0)
    expect(restsOf(queue)).toEqual([])
    expect([...deliveries.rows.values()][0]).toMatchObject({
      state: 'partly',
      messages: [{ kind: 'photo', unknown: true }, { kind: 'text' }]
    })
    expect(stateOf(memory, runId)).toBe(RUN_STATE.Published)

    await stage.handle(runId, PUBLISHING_ACTION.Resend, false)
    await stage.handle(runId, PUBLISHING_ACTION.Resend, false)

    expect(network.sent.map(({ message }) => message.kind)).toEqual(['text'])
    expect([...deliveries.rows.values()][0]).toMatchObject({
      state: 'delivered',
      messages: [{ unknown: true }, { id: 1 }]
    })
    expect([...deliveries.rows.values()][0]?.error).toBeUndefined()
    expect(stateOf(memory, runId)).toBe(RUN_STATE.Published)
  })

  it('sends the rest itself, to the channel that misses it alone, 2 and then 3 minutes later, and then leaves it', async () => {
    const { stage, memory, runId, network, deliveries, queue } = await setUp({ second: true })
    // The first channel gets the photo alone, the second the whole post
    network.failures.push(null, SEND_FAILURE.Lasting)

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    expect(stateOf(memory, runId)).toBe(RUN_STATE.Publishing)
    expect(restsOf(queue)).toMatchObject([{ payload: { runId, later: 0 }, delayMs: 2 * MINUTE }])

    network.failures.push(SEND_FAILURE.Lasting)
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, false, { later: 0 })
    expect(restsOf(queue)[1]).toMatchObject({ payload: { runId, later: 1 }, delayMs: 3 * MINUTE })

    network.failures.push(SEND_FAILURE.Lasting)
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, false, { later: 1 })

    expect(restsOf(queue)).toHaveLength(2)
    expect(stateOf(memory, runId)).toBe(RUN_STATE.Published)
    expect([...deliveries.rows.values()].map(({ state }) => state)).toEqual(['partly', 'delivered'])
    expect(network.sent.map(({ chat }) => chat)).toEqual(['@owner_channel', '@second_channel', '@second_channel'])
  })

  it('tells the user once how much of a post a channel got and why, when the rest does not go out (I-109)', async () => {
    const { stage, runId, network, notifier } = await setUp()
    network.failures.push(null, SEND_FAILURE.Lasting, SEND_FAILURE.Lasting, SEND_FAILURE.Lasting)
    const partly = (): unknown[] => notifier.told.filter(({ kind }) => kind === NOTIFICATION_KIND.PostPartlyDelivered)

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, false, { later: 0 })
    expect(partly()).toEqual([])
    await stage.handle(runId, PUBLISHING_ACTION.SendRest, false, { later: 1 })

    expect(partly()).toEqual([
      expect.objectContaining({
        key: `post.partly_delivered:${runId}:main`,
        params: expect.objectContaining({
          runId,
          botId: BOT_ID,
          channel: ownerConfiguration.destinations[0]?.channel,
          sent: 1,
          total: 2,
          reason: expect.any(String) as string
        }) as object
      })
    ])
  })

  it('publishes the run once the rest went out, with the same text, and sends nothing of a post taken down meanwhile', async () => {
    const sent = await setUp()
    sent.network.failures.push(null, SEND_FAILURE.Lasting)
    await sent.stage.handle(sent.runId, PUBLISHING_ACTION.Publish, false)
    const text = [...sent.deliveries.rows.values()][0]?.messages[1]?.body

    await sent.stage.handle(sent.runId, PUBLISHING_ACTION.SendRest, false)

    expect(sent.network.sent.map(({ message }) => message.body)).toEqual(['https://example.com/a.jpg', text])
    expect(restsOf(sent.queue)).toHaveLength(1)
    expect(stateOf(sent.memory, sent.runId)).toBe(RUN_STATE.Published)

    const down = await setUp()
    down.network.failures.push(null, SEND_FAILURE.Lasting)
    await down.stage.handle(down.runId, PUBLISHING_ACTION.Publish, false)
    await down.stage.handle(down.runId, PUBLISHING_ACTION.TakeDown, false)
    await down.stage.handle(down.runId, PUBLISHING_ACTION.SendRest, false)

    expect(down.network.sent).toHaveLength(1)
    expect([...down.deliveries.rows.values()][0]).toMatchObject({ state: 'deleted' })
    expect(stateOf(down.memory, down.runId)).toBe(RUN_STATE.Published)
  })

  it("never lets a resend work beside the service's own sending of the rest, or beside another resend", async () => {
    const { stage, runs, memory, runId, network } = await setUp()
    network.failures.push(null, SEND_FAILURE.Lasting)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: 'early' })
    expect(network.sent).toHaveLength(1)

    await stage.handle(runId, PUBLISHING_ACTION.SendRest, false, { later: 1 })
    await runs.complete(runId, STAGE.Publishing, RUN_STATE.Published)
    expect(await runs.beginResend(runId, 'first')).not.toBeNull()
    expect(await runs.beginResend(runId, 'second')).toBeNull()
    expect(await runs.begin(runId, STAGE.Publishing)).toBeNull()
    expect(await runs.beginResend('00000000-0000-4000-8000-0000000000ff', 'first')).toBeNull()
    expect(await runs.beginResend(runId, 'first')).not.toBeNull()
    expect(stateOf(memory, runId)).toBe(RUN_STATE.Publishing)
  })

  it('leaves a post published when sending the rest of it breaks, and tries a passing failure again', async () => {
    const limited = await setUp()
    limited.network.failures.push(null, SEND_FAILURE.Lasting, SEND_FAILURE.Passing)
    await limited.stage.handle(limited.runId, PUBLISHING_ACTION.Publish, false)
    await expect(limited.stage.handle(limited.runId, PUBLISHING_ACTION.SendRest, false)).rejects.toThrow(PassingFailure)
    await limited.stage.handle(limited.runId, PUBLISHING_ACTION.SendRest, false)
    expect(limited.network.sent).toHaveLength(2)

    const broken = await setUp()
    broken.network.failures.push(null, SEND_FAILURE.Lasting)
    await broken.stage.handle(broken.runId, PUBLISHING_ACTION.Publish, false)
    broken.deliveries.open = () => Promise.reject(new Error('the store is down'))
    await broken.stage.handle(broken.runId, PUBLISHING_ACTION.SendRest, false)

    expect(stateOf(broken.memory, broken.runId)).toBe(RUN_STATE.Published)
  })

  it('ends a run not delivered for a refused token or a missing one, and the last try of a passing failure', async () => {
    const refused = await setUp()
    refused.network.failures.push(SEND_FAILURE.Lasting)
    await refused.stage.handle(refused.runId, PUBLISHING_ACTION.Publish, false)
    expect(stateOf(refused.memory, refused.runId)).toBe(RUN_STATE.NotDelivered)
    expect([...refused.deliveries.rows.values()][0]).toMatchObject({ state: 'failed' })

    const tokenless = await setUp({ token: false })
    await tokenless.stage.handle(tokenless.runId, PUBLISHING_ACTION.Publish, false)
    expect([...tokenless.deliveries.rows.values()][0]).toMatchObject({
      state: 'failed',
      error: 'the destination has no token'
    })

    const last = await setUp()
    last.network.failures.push(SEND_FAILURE.Passing)
    await last.stage.handle(last.runId, PUBLISHING_ACTION.Publish, true)
    expect(stateOf(last.memory, last.runId)).toBe(RUN_STATE.NotDelivered)
  })

  it('sends again what a post did not deliver, and publishes the run then', async () => {
    const { stage, memory, runId, network } = await setUp()
    network.failures.push(SEND_FAILURE.Lasting)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    await stage.handle(runId, PUBLISHING_ACTION.Resend, false)
    await stage.handle(runId, PUBLISHING_ACTION.Resend, false)

    expect(network.sent).toHaveLength(2)
    expect(stateOf(memory, runId)).toBe(RUN_STATE.Published)
  })

  it('leaves a resend that fails again to the queue, and fails a run whose stage breaks', async () => {
    const { stage, runId, network } = await setUp()
    network.failures.push(SEND_FAILURE.Lasting, SEND_FAILURE.Lasting)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    await stage.handle(runId, PUBLISHING_ACTION.Resend, false)

    const broken = await setUp()
    broken.deliveries.open = () => Promise.reject(new Error('the store is down'))
    await broken.stage.handle(broken.runId, PUBLISHING_ACTION.Publish, false)
    expect(broken.memory.runs.get(broken.runId)).toMatchObject({
      state: 'failed',
      stages: { publishing: { error: 'the store is down' } }
    })
    const resent = await setUp()
    resent.network.failures.push(SEND_FAILURE.Lasting)
    await resent.stage.handle(resent.runId, PUBLISHING_ACTION.Publish, false)
    resent.deliveries.open = () => Promise.reject(new Error('the store is down'))
    await expect(resent.stage.handle(resent.runId, PUBLISHING_ACTION.Resend, false)).rejects.toThrow(
      'the store is down'
    )
    expect(network.sent).toHaveLength(0)
  })

  it("takes a run's post down, and deletes the posts past their bot's retention period", async () => {
    const kept = await setUp({ retentionDays: 3 })
    await kept.stage.handle(kept.runId, PUBLISHING_ACTION.Publish, false)

    expect(await kept.stage.deleteExpired()).toBe(0)
    now = new Date(now.getTime() + 4 * DAY)
    expect(await kept.stage.deleteExpired()).toBe(1)
    expect(kept.network.deleted).toEqual([1, 2])
    expect([...kept.deliveries.rows.values()][0]).toMatchObject({ state: 'deleted', deletedAt: now })

    const down = await setUp()
    await down.stage.handle(down.runId, PUBLISHING_ACTION.Publish, false)
    await down.stage.handle(down.runId, PUBLISHING_ACTION.TakeDown, false)
    await down.stage.handle(down.runId, PUBLISHING_ACTION.TakeDown, false)
    expect(down.network.deleted).toEqual([1, 2])

    const tokenless = await setUp({ token: false })
    await tokenless.deliveries.open({
      runId: tokenless.runId,
      destinationId: 'main',
      botId: BOT_ID,
      chat: '@c',
      messages: []
    })
    await tokenless.stage.handle(tokenless.runId, PUBLISHING_ACTION.TakeDown, false)
    expect(tokenless.network.deleted).toEqual([])
  })

  it("deletes a post by the bot's period in force, whenever it was sent", async () => {
    const { stage, runId, network, bots } = await setUp()
    const keep = async (days: number | null): Promise<void> => {
      const bot = await bots.read(ANN, BOT_ID)
      if (!bot.ok) throw new Error('no bot')
      const retention = { enabled: days !== null, days: days ?? 3 }
      const configuration = { ...bot.value.configuration, retention }
      const saved = await bots.update(ANN, BOT_ID, { version: bot.value.version, configuration })
      if (!saved.ok) throw new Error('the bot was not saved')
    }
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    now = new Date(now.getTime() + 4 * DAY)
    expect(await stage.deleteExpired()).toBe(0)

    await keep(7)
    expect(await stage.deleteExpired()).toBe(0)
    await keep(null)
    expect(await stage.deleteExpired()).toBe(0)
    await keep(3)
    expect(await stage.deleteExpired()).toBe(1)
    expect(network.deleted).toEqual([1, 2])
  })

  it('empties the posts of previews and of test runs after 7 days of their own, whatever the bot retention is (I-128)', async () => {
    const { stage, eraser, deliveries, runId } = await setUp({ retentionDays: 3 })
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    eraser.emptiedPosts = 2

    // The pass counts the posts it emptied beside the deliveries it deleted, and reads the cutoff 7 days before now
    expect(await stage.deleteExpired()).toBe(2)
    expect(eraser.emptied).toEqual([{ before: new Date(now.getTime() - 7 * DAY), at: now }])
    expect([...deliveries.rows.values()][0]).toMatchObject({ state: 'delivered' })

    now = new Date(now.getTime() + 4 * DAY)
    expect(await stage.deleteExpired()).toBe(3)
  })

  it('goes on when the posts of the previews cannot be emptied, which the next pass tries again', async () => {
    const { stage, eraser, runId } = await setUp({ retentionDays: 3 })
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    now = new Date(now.getTime() + 4 * DAY)
    eraser.refusesEmptying = true

    expect(await stage.deleteExpired()).toBe(1)
    eraser.refusesEmptying = false
    expect(await stage.deleteExpired()).toBe(0)
    expect(eraser.emptied).toHaveLength(1)
  })

  it('cleans up the old candidate records at each pass, and goes on when the clean-up fails (I-116)', async () => {
    const { stage, runs, runId } = await setUp({ retentionDays: 3 })
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    const cleanUp = jest.spyOn(runs, 'deleteOldCandidates').mockResolvedValue(12)

    expect(await stage.deleteExpired()).toBe(0)
    expect(cleanUp).toHaveBeenCalledTimes(1)
    cleanUp.mockRejectedValue(new Error('the store is down'))
    now = new Date(now.getTime() + 4 * DAY)
    expect(await stage.deleteExpired()).toBe(1)
    expect(cleanUp).toHaveBeenCalledTimes(2)
  })

  it('deletes the other posts past their retention when one cannot be deleted, which the next pass tries again', async () => {
    const { stage, runId, network, deliveries } = await setUp({ retentionDays: 3, second: true })
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    const [first] = [...deliveries.rows.values()]
    if (first === undefined) throw new Error('no delivery')
    for (const destinationId of ['before', 'after'])
      await deliveries.save({ ...first, destinationId: 'main', runId: destinationId, chat: `@${destinationId}` })
    network.refusesIn.add(first.chat)
    now = new Date(now.getTime() + 4 * DAY)

    expect(await stage.deleteExpired()).toBe(3)
    expect(deliveries.rows.get(`${runId}/${first.destinationId}`)).toMatchObject({ state: 'delivered' })

    network.refusesIn.clear()
    expect(await stage.deleteExpired()).toBe(1)
  })

  it('writes a post that reached no destination again, once for the job, and sends that (I-110)', async () => {
    const { stage, runId, network, memory, rewriter, deliveries } = await setUp()
    network.failures.push(SEND_FAILURE.Lasting)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    expect(memory.runs.get(runId)?.state).toBe(RUN_STATE.NotDelivered)
    rewriter.outcome = { failed: 'no key', passing: false }

    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: 'first' })

    expect(memory.runs.get(runId)?.state).toBe(RUN_STATE.NotDelivered)
    expect([...deliveries.rows.values()][0]?.error).toBe('the post was not written again: no key')

    rewriter.outcome = { failed: 'overloaded', passing: true }
    await expect(stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: 'second' })).rejects.toBeInstanceOf(
      PassingFailure
    )
    rewriter.outcome = undefined
    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: 'second' })

    expect(memory.runs.get(runId)?.state).toBe(RUN_STATE.Published)
    // The job tried again fills no fixed item a second time
    expect(rewriter.asked).toEqual([true, true, false])
  })

  it('ends the run rejected when the post written again has nothing left (I-110)', async () => {
    const { stage, runId, network, memory, rewriter, posts } = await setUp()
    network.failures.push(SEND_FAILURE.Lasting)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    rewriter.outcome = { version: 1, rejected: ['main'] }
    await posts.replace(runId, [])
    network.sent.length = 0

    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: 'first' })

    expect(memory.runs.get(runId)?.state).toBe(RUN_STATE.Rejected)
    expect(network.sent).toHaveLength(0)
  })

  it('reports what the run went without, with every secret cleaned from the reasons (I-112)', async () => {
    const { runId, memory, reports, records } = await setUp()
    const run = memory.runs.get(runId)
    if (run === undefined) throw new Error('no run')
    const { search, writing, publishing } = run.stages
    memory.runs.set(runId, {
      ...run,
      stages: {
        publishing,
        search: {
          ...search,
          failedSources: [{ sourceId: 'tavily', reason: `refused ${TOKEN}` }],
          outside: [
            {
              sourceId: 'google-news',
              searches: 12,
              leftOut: 2,
              reason: `refused ${TOKEN}`,
              refused: 3,
              triedAgain: 2,
              waitedMs: 150_000
            },
            { sourceId: 'rss', searches: 4, leftOut: 0, reason: '', refused: 1, triedAgain: 1, waitedMs: 30_000 }
          ],
          leftOutOfRussia: 4
        },
        writing: { ...writing, footerFallbacks: [{ destinationId: 'main', reason: 'a repeat' }] }
      }
    })
    const failed = { itemId: 'nbu-rates', reason: 'api.example answered 500' }
    await records.save({ runId }, { failed })
    // An item that was filled is not named
    await records.save({ runId }, { filled: aFilledFixedItem({ id: 'filled' }) })

    const report = await reports.of(ANN, BOT_ID, runId)

    expect(report?.problems).toEqual({
      leftOutOfRussia: 4,
      failedSources: [{ source: 'tavily', reason: 'refused [redacted]' }],
      // Only a source that left a search out is named, with the reason cleaned of what has the form of a secret
      searchesLeftOut: [{ source: 'google-news', count: 2, reason: 'refused [redacted]' }],
      leftOutItems: [{ item: expect.any(String) as string, reason: 'api.example answered 500' }],
      footerFallbacks: [{ channel: '@owner_channel', reason: 'a repeat' }],
      channelsLeftOut: []
    })
  })

  it.each(['test', 'off'] as const)(
    'names a channel that was %s when the run started as one it went without',
    async (mode) => {
      const { runId, reports } = await setUp({ second: true, secondMode: mode })

      const report = await reports.of(ANN, BOT_ID, runId)

      expect(report?.problems.channelsLeftOut).toEqual([{ channel: '@second_channel', mode }])
    }
  )

  it('ends a run that broke off in the publishing as published when its post is out (I-107)', async () => {
    const { stage, runId, memory, queue, deliveries } = await setUp()
    const before = now
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    const run = memory.runs.get(runId)
    if (run === undefined) throw new Error('no run')
    const publishing = { state: STAGE_STATE.Running, attempts: 1 }
    memory.runs.set(runId, { ...run, state: RUN_STATE.Publishing, stages: { ...run.stages, publishing } })
    await queue.consume(stageQueue(STAGE.Publishing), () => Promise.resolve())
    await queue.runPending()
    now = new Date(now.getTime() + 31 * 60_000)

    try {
      await stage.recoverBrokenRuns()
    } finally {
      now = before
    }

    expect(deliveries.rows.size).toBeGreaterThan(0)
    expect(stateOf(memory, runId)).toBe(RUN_STATE.Published)
  })

  it("tells the user once that the bot's way into a channel is lost, and ends it when a post goes out there", async () => {
    const { stage, runId, network, notifier } = await setUp()
    const lost = (): number => notifier.told.filter(({ kind }) => kind === NOTIFICATION_KIND.BotTokenLost).length
    network.accessLost = true
    network.failures.push(SEND_FAILURE.Lasting)

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(lost()).toBe(1)
    expect(notifier.ongoing.size).toBe(1)
    network.failures.push(SEND_FAILURE.Lasting)
    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: 'resend-1' })
    expect(lost()).toBe(1)

    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { jobId: 'resend-2' })
    expect(notifier.ongoing.size).toBe(0)
  })

  it('tells nothing of a refusal that says nothing of the way into the channel', async () => {
    const { stage, runId, network, notifier } = await setUp()
    network.failures.push(SEND_FAILURE.Lasting)

    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    expect(notifier.told.map(({ kind }) => kind)).not.toContain(NOTIFICATION_KIND.BotTokenLost)
  })

  it('takes its jobs and the pass of the retention from the queues', async () => {
    const { stage, memory, runId, queue, network } = await setUp()
    network.failures.push(null, SEND_FAILURE.Lasting)
    await new PublishingStageConsumer(
      queue,
      stage,
      'default',
      ONE_JOB_A_STAGE,
      noOldNotifications,
      noSignUps,
      noSignUps,
      { prune: () => Promise.resolve(0) },
      noMaintenance
    ).onApplicationBootstrap()
    await queue.send(maintenanceQueue, { task: 'retention' }, { id: 'retention-1' })

    await queue.runPending()

    expect(stateOf(memory, runId)).toBe(RUN_STATE.Published)
    expect(network.sent).toHaveLength(2)
  })

  it('holds its job at a stop when it is in the middle of a message, and no other job of its queues (I-249)', async () => {
    const { stage, queue } = await setUp()
    await new PublishingStageConsumer(
      queue,
      stage,
      'default',
      ONE_JOB_A_STAGE,
      noOldNotifications,
      noSignUps,
      noSignUps,
      { prune: () => Promise.resolve(0) },
      noMaintenance
    ).onApplicationBootstrap()

    const [publishing, maintenance] = queue.consumed
    expect(publishing?.queue).toContain('publishing')
    expect(publishing?.options).toMatchObject({ atStop: AT_STOP.Hold })
    expect(maintenance?.options).toBeUndefined()
  })

  it('hands the pruning of the sign-up to its own job, and does not run the retention for it (I-153)', async () => {
    const { stage, queue } = await setUp()
    const run = jest.fn(() => Promise.resolve())
    const deleteOld = jest.fn(() => Promise.resolve(0))
    const runInvitations = jest.fn(() => Promise.resolve())
    const prune = jest.fn(() => Promise.resolve(0))
    await new PublishingStageConsumer(
      queue,
      stage,
      'default',
      ONE_JOB_A_STAGE,
      { deleteOld } as unknown as Notifications,
      { run },
      { run: runInvitations },
      { prune },
      noMaintenance
    ).onApplicationBootstrap()

    await queue.send(maintenanceQueue, { task: MAINTENANCE_TASK.PruneSignUps }, { id: 'prune-sign-ups-1' })
    await queue.runPending()

    expect(run).toHaveBeenCalledTimes(1)
    // The invitations to a bot are kept up in the same pass (task 22.3)
    expect(runInvitations).toHaveBeenCalledTimes(1)
    // And so is the clean-up of the readers who stopped or were removed (task 27.3)
    expect(prune).toHaveBeenCalledTimes(1)
    expect(deleteOld).not.toHaveBeenCalled()
  })
})

describe("the runner's consumer of the maintenance window", () => {
  it('hands the minute of a scheduled maintenance to its settling, and does not run the retention for it (14.6)', async () => {
    const { stage, queue } = await setUp()
    const settle = jest.fn(() => Promise.resolve())
    const deleteOld = jest.fn(() => Promise.resolve(0))
    await new PublishingStageConsumer(
      queue,
      stage,
      'default',
      ONE_JOB_A_STAGE,
      { deleteOld } as unknown as Notifications,
      { run: () => Promise.resolve() },
      { run: () => Promise.resolve() },
      { prune: () => Promise.resolve(0) },
      { settle } as never
    ).onApplicationBootstrap()

    await queue.send(maintenanceQueue, { task: MAINTENANCE_TASK.MaintenanceWindow }, { id: 'window-1' })
    await queue.runPending()

    expect(settle).toHaveBeenCalledTimes(1)
    expect(deleteOld).not.toHaveBeenCalled()
  })
})

describe("the runner's consumer of a clearing", () => {
  it('hands a job that names the admin to the stage, which clears the run', async () => {
    const { stage, runId, queue, eraser } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    await new PublishingStageConsumer(
      queue,
      stage,
      'default',
      ONE_JOB_A_STAGE,
      noOldNotifications,
      noSignUps,
      noSignUps,
      { prune: () => Promise.resolve(0) },
      noMaintenance
    ).onApplicationBootstrap()
    await queue.send(
      stageQueue(STAGE.Publishing),
      { runId, action: PUBLISHING_ACTION.Clear, askedBy: ANN.id },
      { id: 'clear-1' }
    )

    await queue.runPending()

    expect(eraser.erased.map((erased) => erased.runId)).toEqual([runId])
  })
})

describe("a user's resend and take-down", () => {
  it("queue a job of the runner for a run of the user's bot only, and the API schedules the retention", async () => {
    const { publications, runId, queue } = await setUp()
    const controller = new PublicationsController(publications)

    expect(await controller.resend(ANN, BOT_ID, runId)).toEqual({ queued: true })
    expect(await controller.takeDown(ANN, BOT_ID, runId)).toEqual({ queued: true })
    await expect(controller.resend({ ...ANN, id: 'bob' }, BOT_ID, runId)).rejects.toMatchObject({ status: 404 })
    await expect(controller.takeDown(ANN, BOT_ID, 'other-run')).rejects.toMatchObject({ status: 404 })
    expect(
      queue.sent.filter((job) => job.queue === stageQueue(STAGE.Publishing).name).map((job) => job.payload)
    ).toEqual([
      { runId },
      { runId, action: 'resend', askedBy: ANN.id },
      { runId, action: 'take-down', askedBy: ANN.id }
    ])
    await publications.scheduleMaintenance()
    expect(queue.schedules.get('retention')).toEqual({
      queue: 'maintenance',
      schedule: { cron: '0 * * * *', timeZone: 'UTC' },
      payload: { task: 'retention' }
    })
    expect(queue.schedules.get('prune-sign-ups')).toEqual({
      queue: 'maintenance',
      schedule: { cron: '17 * * * *', timeZone: 'UTC' },
      payload: { task: 'prune-sign-ups' }
    })
  })
})

describe("an admin's clearing of a run", () => {
  it('takes every message of the post down first, then lets the store delete the run, with the minimum of kept runs of its bot', async () => {
    const { stage, runId, network, eraser } = await setUp({ second: true })
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    await stage.handle(runId, PUBLISHING_ACTION.Clear, false, { askedBy: ANN.id })

    expect(network.deleted).toEqual([1, 2, 3, 4])
    expect(eraser.erased).toEqual([{ runId, minKeptRuns: ownerConfiguration.sources.outlets.minKeptRuns }])
  })

  it('asks the bots library to let the bot’s public snapshot follow once the run is erased, and a refusal of it never undoes the clearing (I-203)', async () => {
    const { stage, runId, eraser, followed } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    await stage.handle(runId, PUBLISHING_ACTION.Clear, false, { askedBy: ANN.id })

    expect(eraser.erased).toHaveLength(1)
    expect(followed).toEqual([BOT_ID])
    const refusing = await setUp({ followRefuses: true })
    await refusing.stage.handle(refusing.runId, PUBLISHING_ACTION.Publish, false)

    await refusing.stage.handle(refusing.runId, PUBLISHING_ACTION.Clear, false, { askedBy: ANN.id })

    expect(refusing.eraser.erased).toHaveLength(1)
    expect(refusing.followed).toEqual([BOT_ID])
  })

  it('asks nothing of the bots library for a run that was not erased', async () => {
    const { stage, runId, network, followed } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    network.refusesDeleting = true

    await stage.handle(runId, PUBLISHING_ACTION.Clear, false)

    expect(followed).toEqual([])
  })

  it('counts a message already gone as deleted, and skips a post that was taken down', async () => {
    const { stage, runId, network, eraser } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    await stage.handle(runId, PUBLISHING_ACTION.TakeDown, false)
    network.deleted.length = 0

    await stage.handle(runId, PUBLISHING_ACTION.Clear, false)

    expect(network.deleted).toEqual([])
    expect(eraser.erased).toHaveLength(1)
  })

  it('leaves the store as it is when a message cannot be deleted, keeps the reason without the token, and works again when asked again', async () => {
    const { stage, runId, network, eraser, deliveries } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    network.refusesDeleting = true

    await stage.handle(runId, PUBLISHING_ACTION.Clear, false)

    expect(eraser.erased).toEqual([])
    const [delivery] = [...deliveries.rows.values()]
    expect(delivery?.error).toContain('could not be cleared')
    expect(delivery?.error).not.toContain(TOKEN)
    network.refusesDeleting = false
    await stage.handle(runId, PUBLISHING_ACTION.Clear, false)
    expect(eraser.erased).toHaveLength(1)
  })

  it('does not delete when the destination has no token, and does nothing for a run that is gone, one a run works beside or one refused', async () => {
    const { stage, runId, eraser, deliveries } = await setUp({ token: false })
    await deliveries.save({
      runId,
      destinationId: 'main',
      botId: BOT_ID,
      chat: '@c',
      messages: [{ kind: 'text', body: 'b', id: 5 }],
      state: 'delivered'
    })

    await stage.handle(runId, PUBLISHING_ACTION.Clear, false)
    expect(eraser.erased).toEqual([])

    const second = await setUp()
    await second.stage.handle(second.runId, PUBLISHING_ACTION.Publish, false)
    second.eraser.outcome = { refused: 'running' }
    await second.stage.handle(second.runId, PUBLISHING_ACTION.Clear, false)
    expect(second.eraser.erased).toHaveLength(1)

    await second.stage.handle('00000000-0000-4000-8000-0000000000ff', PUBLISHING_ACTION.Clear, false)
    expect(second.eraser.erased).toHaveLength(1)
  })
})

describe("an admin's clearing of a run, when things go wrong at the channel", () => {
  it('takes no message down while a run of the bot works', async () => {
    const { stage, runId, network, eraser } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    eraser.working = true

    await stage.handle(runId, PUBLISHING_ACTION.Clear, false)

    expect(network.deleted).toEqual([])
    expect(eraser.erased).toEqual([])
  })

  it('marks a delivery deleted once its messages are down, even when the store then refuses', async () => {
    const { stage, runId, eraser, deliveries } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    eraser.outcome = { refused: 'running' }

    await stage.handle(runId, PUBLISHING_ACTION.Clear, false)

    expect([...deliveries.rows.values()].map((delivery) => delivery.state)).toEqual(['deleted'])
  })

  it('leaves a passing failure of the network to the queue, until the last try', async () => {
    const { stage, runId, network, eraser, deliveries } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    network.passingOnDelete = true

    await expect(stage.handle(runId, PUBLISHING_ACTION.Clear, false)).rejects.toBeInstanceOf(PassingFailure)
    expect(eraser.erased).toEqual([])
    const [delivery] = [...deliveries.rows.values()]
    expect(delivery?.error).not.toContain(TOKEN)

    await stage.handle(runId, PUBLISHING_ACTION.Clear, true)
    expect(eraser.erased).toEqual([])
  })
})

describe("a run's report", () => {
  const found = (title: string): CandidateRecord => ({
    topicId: 'economy',
    query: 'q',
    title,
    link: `https://a.example/${title}`,
    source: 'a.example',
    summary: '',
    publishedAt: now,
    foundBy: ['tavily'],
    fate: 'found'
  })

  it("tells the run's bot's user alone what became of its news and its post, before and after it went out", async () => {
    const { stage, memory, runId, reports } = await setUp()
    const part = ownerConfiguration.topics.find((topic) => topic.parts.length > 0)
    const partId = part?.parts[0]?.id ?? ''
    const placed = { topicId: part?.id ?? '', partId }
    memory.candidates.set(runId, [
      { ...found('Taken'), ...placed, fate: 'taken', keptIn: placed, importance: 4 } as CandidateRecord,
      { ...found('Fixed'), fate: 'excluded', excludedGroup: 'fixed:usd' } as CandidateRecord,
      { ...found('War'), fate: 'excluded', excludedGroup: 'war' } as CandidateRecord,
      {
        ...found('Gone'),
        topicId: 'gone',
        partId: 'gone',
        fate: 'kept',
        keptIn: { topicId: 'gone' },
        foundBy: ['wider-search']
      } as CandidateRecord
    ])
    const controller = new RunReportsController(reports)

    const before = await controller.get(ANN, BOT_ID, runId)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    const after = await controller.get(ANN, BOT_ID, runId)

    const name = `${part?.name ?? ''}: ${part?.parts[0]?.name ?? ''}`
    expect(before.topics.map((topic) => topic.name)).toEqual([name, expect.any(String), 'gone: gone'])
    expect(before.topics[1]?.byGroup).toEqual([{ count: 1 }, { group: 'war', count: 1 }])
    expect(before.topics[1]?.bySource).toEqual([{ source: 'tavily', count: 2 }])
    expect(before.kept).toEqual([
      expect.objectContaining({ title: 'Taken', topic: name, importance: 4 }),
      // What the wider search of a test run alone found is marked
      expect.objectContaining({ title: 'Gone', topic: 'gone', widerOnly: true })
    ])
    expect(before.kept[0]).not.toHaveProperty('widerOnly')
    expect(before.posts).toEqual([
      expect.objectContaining({ destinationId: 'main', channel: '@owner_channel', state: 'pending' })
    ])
    expect(before.posts[0]?.messages.map(({ kind, sent }) => [kind, sent])).toEqual([
      ['photo', false],
      ['text', false]
    ])
    expect(after.posts[0]).toMatchObject({ state: 'delivered', deliveredAt: now.toISOString() })
    expect(after.posts[0]?.messages.every((message) => message.sent)).toBe(true)
    await expect(controller.get({ ...ANN, id: 'bob' }, BOT_ID, runId)).rejects.toMatchObject({ status: 404 })
    await expect(controller.get(ANN, BOT_ID, 'other-run')).rejects.toMatchObject({ status: 404 })
  })

  it('tells why a post did not go out, and when it was taken down', async () => {
    const { stage, runId, reports } = await setUp({ token: false })
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    const report = await reports.of(ANN, BOT_ID, runId)

    expect(report?.posts[0]).toMatchObject({ state: 'failed', error: 'the destination has no token' })
    const taken = await setUp()
    await taken.stage.handle(taken.runId, PUBLISHING_ACTION.Publish, false)
    await taken.stage.handle(taken.runId, PUBLISHING_ACTION.TakeDown, false)
    expect((await taken.reports.of(ANN, BOT_ID, taken.runId))?.posts[0]).toMatchObject({
      state: 'deleted',
      deletedAt: now.toISOString()
    })
  })
})

describe('the report of a preview whose post the retention emptied (I-128)', () => {
  it('shows the post as deleted, with no text', async () => {
    const { runId, reports, posts } = await setUp()
    expect((await reports.of(ANN, BOT_ID, runId))?.posts[0]?.messages).not.toEqual([])
    const [written] = posts.posts
    if (written === undefined) throw new Error('no post')
    posts.posts.splice(0, posts.posts.length, { ...written, blocks: [], deletedAt: now })

    expect((await reports.of(ANN, BOT_ID, runId))?.posts[0]).toMatchObject({
      messages: [],
      deletedAt: now.toISOString()
    })
  })
})

describe('the report of a channel test whose post the retention emptied (I-151)', () => {
  it('shows the post as deleted with no text, though its delivery still records the messages', async () => {
    const { stage, runId, reports, posts } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    expect((await reports.of(ANN, BOT_ID, runId))?.posts[0]).toMatchObject({ state: 'delivered' })
    const [written] = posts.posts
    if (written === undefined) throw new Error('no post')
    posts.posts.splice(0, posts.posts.length, { ...written, blocks: [], deletedAt: now })

    const [post] = (await reports.of(ANN, BOT_ID, runId))?.posts ?? []

    expect(post).toMatchObject({ state: 'delivered', messages: [], deletedAt: now.toISOString() })
  })
})

describe('a send that is tried again', () => {
  it('is logged with its reason, the token left out (I-57)', async () => {
    const { stage, runId, network } = await setUp()
    network.failures.push(SEND_FAILURE.Passing)
    const warned = jest.spyOn(log, 'warn')

    await expect(stage.handle(runId, PUBLISHING_ACTION.Publish, false)).rejects.toThrow(PassingFailure)

    expect(warned).toHaveBeenCalledWith(
      expect.objectContaining({ runId, destinationId: 'main', reason: expect.not.stringContaining(TOKEN) as string }),
      'a send is tried again'
    )
    warned.mockRestore()
  })
})

/** Holds the network's next send until the returned function lets it, and counts the sends it has taken. */
function holdSends(network: FakeNetwork): { readonly taken: () => number; readonly release: () => void } {
  const send = network.send.bind(network)
  let release = (): void => undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  let taken = 0
  network.send = async (...call) => {
    taken += 1
    if (taken === 1) await held
    return send(...call)
  }
  return { taken: () => taken, release }
}

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

describe('publishing jobs at once', () => {
  it("takes a run's post down only after the job that publishes it has ended, so that no message stays in the channel", async () => {
    const { stage, runId, network, deliveries } = await setUp()
    const sends = holdSends(network)

    const publishing = stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    const takingDown = stage.handle(runId, PUBLISHING_ACTION.TakeDown, false)
    await settle()
    expect(network.deleted).toEqual([])
    sends.release()
    await Promise.all([publishing, takingDown])

    expect(network.deleted).toEqual([1, 2])
    expect((await deliveries.ofRun(runId)).map(({ state }) => state)).toEqual(['deleted'])
  })
})

/** The answers that the runner tells the person who asked for a clearing, a resend or a take-down (I-115). */
const answersOf = (notifier: RecordingNotifier): { kind: string; userId: string; params: Record<string, unknown> }[] =>
  notifier.told
    .filter(({ kind }) => [ANSWER_KIND.Clear, ANSWER_KIND.Resend, ANSWER_KIND.TakeDown].some((each) => each === kind))
    .map(({ kind, userId, params }) => ({ kind, userId, params: { ...params } }))
const ADMIN_ID = '00000000-0000-4000-8000-0000000000ad'

describe("the answer to an admin's clearing of a run (I-115)", () => {
  it('tells the admin what was deleted and that nothing is left, or what is', async () => {
    const done = await setUp({ second: true })
    await done.stage.handle(done.runId, PUBLISHING_ACTION.Publish, false)
    await done.stage.handle(done.runId, PUBLISHING_ACTION.Clear, false, { askedBy: ADMIN_ID })
    expect(answersOf(done.notifier)).toEqual([
      {
        kind: ANSWER_KIND.Clear,
        userId: ADMIN_ID,
        params: expect.objectContaining({
          outcome: ANSWER_OUTCOME.Cleared,
          runId: done.runId,
          botName: 'News',
          messages: 4,
          items: 2,
          candidates: 5
        }) as object
      }
    ])

    const left = await setUp()
    await left.stage.handle(left.runId, PUBLISHING_ACTION.Publish, false)
    left.eraser.outcome = {
      erased: { posts: 1, deliveries: 1, fixedItems: 0, items: 0, candidates: 0, outlets: { removed: 0, kept: 0 } },
      left: ['items', 'posts']
    }
    await left.stage.handle(left.runId, PUBLISHING_ACTION.Clear, false, { askedBy: ADMIN_ID })
    expect(answersOf(left.notifier)[0]?.params).toMatchObject({
      outcome: ANSWER_OUTCOME.ClearedWithLeft,
      left: 'items, posts'
    })
  })

  it('tells why a clearing did nothing: a run of the bot works, a message cannot be deleted, the run is gone, the store refuses', async () => {
    const working = await setUp()
    await working.stage.handle(working.runId, PUBLISHING_ACTION.Publish, false)
    working.eraser.working = true
    await working.stage.handle(working.runId, PUBLISHING_ACTION.Clear, false, { askedBy: ADMIN_ID })

    const kept = await setUp()
    await kept.stage.handle(kept.runId, PUBLISHING_ACTION.Publish, false)
    kept.network.refusesDeleting = true
    await kept.stage.handle(kept.runId, PUBLISHING_ACTION.Clear, false, { askedBy: ADMIN_ID })

    const gone = await setUp()
    await gone.stage.handle('00000000-0000-4000-8000-0000000000ff', PUBLISHING_ACTION.Clear, false, {
      askedBy: ADMIN_ID
    })

    const refused = await setUp()
    await refused.stage.handle(refused.runId, PUBLISHING_ACTION.Publish, false)
    refused.eraser.outcome = { refused: 'running' }
    await refused.stage.handle(refused.runId, PUBLISHING_ACTION.Clear, false, { askedBy: ADMIN_ID })

    expect(answersOf(working.notifier)[0]?.params).toMatchObject({ outcome: ANSWER_OUTCOME.Running })
    const [keptAnswer] = answersOf(kept.notifier)
    expect(keptAnswer?.params).toMatchObject({ outcome: ANSWER_OUTCOME.MessageKept, messages: 0 })
    expect(JSON.stringify(keptAnswer)).not.toContain(TOKEN)
    expect(answersOf(gone.notifier)).toEqual([
      {
        kind: ANSWER_KIND.Clear,
        userId: ADMIN_ID,
        params: { outcome: ANSWER_OUTCOME.Gone, runId: '00000000-0000-4000-8000-0000000000ff' }
      }
    ])
    expect(answersOf(refused.notifier)[0]?.params).toMatchObject({ outcome: ANSWER_OUTCOME.Running })
  })

  it('tells nothing while a passing failure is tried again, tells at the last try that it failed, and tells the outcome of a try after the admin retried the job', async () => {
    const { stage, runId, network, notifier } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    network.passingOnDelete = true
    await expect(stage.handle(runId, PUBLISHING_ACTION.Clear, false, { askedBy: ADMIN_ID })).rejects.toBeInstanceOf(
      PassingFailure
    )
    expect(answersOf(notifier)).toEqual([])

    // The store breaks on the last try: the answer says that the job failed, and the job fails as before
    network.passingOnDelete = false
    const erasing = jest.spyOn(FakeEraser.prototype, 'erase').mockRejectedValueOnce(new Error('the store is down'))
    await expect(stage.handle(runId, PUBLISHING_ACTION.Clear, true, { askedBy: ADMIN_ID })).rejects.toThrow(
      'the store is down'
    )
    erasing.mockRestore()
    expect(answersOf(notifier)).toEqual([
      expect.objectContaining({
        params: expect.objectContaining({ outcome: ANSWER_OUTCOME.Failed, reason: 'the store is down' }) as object
      })
    ])

    // The admin retried the failed job from the queues' page: it ends with its own answer
    await stage.handle(runId, PUBLISHING_ACTION.Clear, false, { askedBy: ADMIN_ID })
    expect(answersOf(notifier).map(({ params }) => params['outcome'])).toEqual([
      ANSWER_OUTCOME.Failed,
      ANSWER_OUTCOME.Cleared
    ])
  })

  it('tells nobody when the job names none', async () => {
    const { stage, runId, notifier } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    await stage.handle(runId, PUBLISHING_ACTION.Clear, false)
    expect(answersOf(notifier)).toEqual([])
  })
})

describe('the answer to a resend (I-115)', () => {
  it('tells what was sent, and that a post that is whole has nothing to send', async () => {
    const { stage, runId, network, notifier } = await setUp()
    network.failures.push(SEND_FAILURE.Lasting)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { askedBy: ANN.id })
    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { askedBy: ANN.id, jobId: 'again' })

    expect(answersOf(notifier)).toEqual([
      expect.objectContaining({
        kind: ANSWER_KIND.Resend,
        userId: ANN.id,
        params: expect.objectContaining({ outcome: ANSWER_OUTCOME.Sent, sent: 2, botName: 'News' }) as object
      }),
      expect.objectContaining({
        params: expect.objectContaining({ outcome: ANSWER_OUTCOME.Whole }) as object
      })
    ])
  })

  it('tells which channels still miss how many messages, and why', async () => {
    const { stage, runId, network, notifier } = await setUp()
    network.failures.push(SEND_FAILURE.Lasting)
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    network.failures.push(null, SEND_FAILURE.Lasting)

    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { askedBy: ANN.id })

    const [answer] = answersOf(notifier)
    expect(answer?.params).toMatchObject({
      outcome: ANSWER_OUTCOME.SentPartly,
      sent: 1,
      missing: 1,
      channels: `${ownerConfiguration.destinations[0]?.channel ?? ''} (1)`,
      reason: expect.any(String) as string
    })
    expect(JSON.stringify(answer)).not.toContain(TOKEN)
  })

  it('tells why a resend was refused: the run is in no state that sends again', async () => {
    const { stage, runId, notifier } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Resend, false, { askedBy: ANN.id })
    expect(answersOf(notifier)[0]?.params).toMatchObject({ outcome: ANSWER_OUTCOME.NotResendable, state: 'writing' })
  })

  it('tells that a post written again was left out, or could not be written', async () => {
    const rejected = await setUp()
    rejected.network.failures.push(SEND_FAILURE.Lasting, SEND_FAILURE.Lasting)
    await rejected.stage.handle(rejected.runId, PUBLISHING_ACTION.Publish, false)
    rejected.rewriter.outcome = { version: 1, rejected: ['main'] }
    await rejected.posts.replace(rejected.runId, [])
    await rejected.stage.handle(rejected.runId, PUBLISHING_ACTION.Resend, false, { askedBy: ANN.id })

    const unwritten = await setUp()
    unwritten.network.failures.push(SEND_FAILURE.Lasting, SEND_FAILURE.Lasting)
    await unwritten.stage.handle(unwritten.runId, PUBLISHING_ACTION.Publish, false)
    unwritten.rewriter.outcome = { failed: 'the model does not answer', passing: false }
    await unwritten.stage.handle(unwritten.runId, PUBLISHING_ACTION.Resend, false, { askedBy: ANN.id })

    expect(answersOf(rejected.notifier)[0]?.params).toMatchObject({ outcome: ANSWER_OUTCOME.Rejected })
    expect(answersOf(unwritten.notifier)[0]?.params).toMatchObject({
      outcome: ANSWER_OUTCOME.NotWritten,
      reason: 'the model does not answer'
    })
  })
})

describe('the answer to a take-down (I-115)', () => {
  it('tells how many messages came down, and that a post already down has none', async () => {
    const { stage, runId, notifier } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)

    await stage.handle(runId, PUBLISHING_ACTION.TakeDown, false, { askedBy: ANN.id })
    await stage.handle(runId, PUBLISHING_ACTION.TakeDown, false, { askedBy: ANN.id })

    expect(
      answersOf(notifier).map(({ kind, userId, params }) => [kind, userId, params['outcome'], params['messages']])
    ).toEqual([
      [ANSWER_KIND.TakeDown, ANN.id, ANSWER_OUTCOME.TakenDown, 2],
      [ANSWER_KIND.TakeDown, ANN.id, ANSWER_OUTCOME.NothingToTakeDown, 0]
    ])
  })

  it('tells which channel kept how many messages and why, and goes on with the others', async () => {
    const { stage, runId, network, notifier, deliveries } = await setUp({ second: true })
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    network.refusesIn.add('@second_channel')

    await stage.handle(runId, PUBLISHING_ACTION.TakeDown, false, { askedBy: ANN.id })

    const [answer] = answersOf(notifier)
    expect(answer?.params).toMatchObject({
      outcome: ANSWER_OUTCOME.TakenDownPartly,
      messages: 2,
      channels: '@second_channel (2)'
    })
    expect(JSON.stringify(answer)).not.toContain(TOKEN)
    expect((await deliveries.ofRun(runId)).map(({ state }) => state).sort()).toEqual(['deleted', 'delivered'])
  })

  it('tells that a destination with no token kept its messages, and leaves a passing failure to the queue until the last try', async () => {
    const tokenless = await setUp({ token: false })
    await tokenless.deliveries.save({
      runId: tokenless.runId,
      destinationId: 'main',
      botId: BOT_ID,
      chat: '@c',
      messages: [{ kind: 'text', body: 'b', id: 5 }],
      state: 'delivered'
    })
    await tokenless.stage.handle(tokenless.runId, PUBLISHING_ACTION.TakeDown, false, { askedBy: ANN.id })
    expect(answersOf(tokenless.notifier)[0]?.params).toMatchObject({
      outcome: ANSWER_OUTCOME.TakenDownPartly,
      messages: 0,
      channels: '@c (1)',
      reason: 'the destination has no token'
    })

    const { stage, runId, network, notifier } = await setUp()
    await stage.handle(runId, PUBLISHING_ACTION.Publish, false)
    network.passingOnDelete = true
    await expect(stage.handle(runId, PUBLISHING_ACTION.TakeDown, false, { askedBy: ANN.id })).rejects.toBeInstanceOf(
      PassingFailure
    )
    expect(answersOf(notifier)).toEqual([])
    await stage.handle(runId, PUBLISHING_ACTION.TakeDown, true, { askedBy: ANN.id })
    expect(answersOf(notifier)[0]?.params).toMatchObject({ outcome: ANSWER_OUTCOME.TakenDownPartly })
  })
})
