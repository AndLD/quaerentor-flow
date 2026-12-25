import type { ApiKeyState } from '@quaerentor/contracts'
import { MemoryBotKeys } from '../../support/memory-bot-keys.js'
import { LanguageModelContentBlocked } from '../../../src/writing/application/language-model-content-blocked.js'
import type { TopicGate } from '../../../src/runs/index.js'
import { type BotConfiguration, botConfigurationSchema } from '@quaerentor/contracts'
import { jest } from '@jest/globals'
import { ONE_JOB_A_STAGE } from '../../support/stage-concurrency.js'
import { keysAre } from '../../support/key-check.js'
import {
  PassingFailure,
  type PostBlock,
  RUN_STATE,
  RUN_TRIGGER,
  type RunTrigger,
  ServiceKeysExhausted,
  STAGE
} from '@quaerentor/kernel'
import { ApiKeys, BotApiKeys, UserKeys } from '../../../src/accounts/index.js'
import { BotSchedules } from '../../../src/bots/application/bot-schedules.js'
import { Bots } from '../../../src/bots/index.js'
import { createLogger } from '../../../src/logging/index.js'
import { Runs } from '../../../src/runs/index.js'
import { LanguageModelFailed } from '../../../src/writing/application/language-model-failed.js'
import { LanguageModelUnavailable } from '../../../src/writing/application/language-model-unavailable.js'
import type { ItemRepository } from '../../../src/writing/application/item-repository.js'
import type { StoredRun } from '../../../src/runs/index.js'
import { RewritePosts } from '../../../src/writing/application/rewrite-posts.js'
import { WritingStage } from '../../../src/writing/application/writing-stage.js'
import { Writings } from '../../../src/writing/application/writings.js'
import type { WrittenPost, WrittenPostRepository } from '../../../src/writing/application/written-post.js'
import type { Item } from '../../../src/writing/domain/item.js'
import { GeminiModels } from '../../../src/writing/infrastructure/gemini-models.js'
import { LanguageModelWithFallback } from '../../../src/writing/infrastructure/gemini/language-model-with-fallback.js'
import { WritingStageConsumer } from '../../../src/writing/interfaces/writing-stage.consumer.js'
import { FakeCipher } from '../../support/fake-cipher.js'
import { MemoryBots } from '../../support/memory-bots.js'
import { MemoryKeys } from '../../support/memory-keys.js'
import { MemoryRuns, RecordingQueue } from '../../support/memory-runs.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'
import { FakeLanguageModel, type FakeReply } from '../../support/writing/fakes/fake-language-model.js'
import type { FixedItemSources } from '../../../src/writing/application/fixed-item-sources.js'
import { aSearchFixedItem } from '../../support/writing/builders/fixed-item.js'
import { NO_FIXED_ITEM_SOURCES } from '../../support/writing/fakes/no-fixed-item-sources.js'
import { MemoryFixedItemRecords } from '../../support/writing/fakes/memory-fixed-item-records.js'
import { largeLimits } from '../../support/plans/no-limits.js'
import { RecordingNotifier } from '../../support/notifications/memory-notifications.js'
import { RunKeys, SERVICE_KEY_HELD } from '../../../src/service-keys/index.js'
import { OPEN_TOPIC_GATE } from '../../support/open-topic-gate.js'

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const KEY = `AIza${'k'.repeat(35)}`
const OWN_KEY = `AIza${'o'.repeat(35)}`
let at = new Date('2026-12-12T10:00:00Z')
const clock = { now: () => at }
const log = createLogger({ service: 'runner', level: 'silent' })

/** The answers of one run with one candidate kept: the selection, the events, the writing, the footer's line and the language check. */
const KEPT: FakeReply[] = [
  {
    answer: {
      items: [{ ref: 'c1', verdict: 'keep', topicId: 'economy', partId: null, importance: 4, excludedGroup: null }]
    }
  },
  { answer: { events: [{ refs: ['n1'], storedRef: null }] } },
  { answer: { items: [{ ref: 'i1', emoji: '💵', numbers: [], dates: [] }], summary: null } },
  { answer: { text: 'Гарного вам дня' } },
  {
    answer: {
      texts: [
        { ref: 't1', problems: [], corrected: null, inLanguage: true },
        { ref: 't2', problems: [], corrected: null, inLanguage: true }
      ]
    }
  }
]

/** The stories in memory. */
class MemoryItems {
  readonly items: Item[] = []

  forRun(_botId: string, runId: string): ItemRepository {
    return {
      addRun: (taken) => {
        this.items.push(...taken)
        return Promise.resolve()
      },
      storedLinks: () =>
        Promise.resolve(new Set(this.items.filter((item) => item.runId !== runId).map((item) => item.link))),
      publishedSince: () => Promise.resolve(this.items.filter((item) => item.runId !== runId)),
      ofThisRun: () => Promise.resolve(this.items.filter((item) => item.runId === runId))
    }
  }
}

/** The two answers of the check of an English bot's post: the texts translated, then read again as clean. */
const ENGLISH_CHECK: FakeReply[] = [
  {
    answer: {
      texts: [
        { ref: 't1', problems: ['Ukrainian'], corrected: 'The bank kept its rate', inLanguage: false },
        { ref: 't2', problems: ['Ukrainian'], corrected: 'Have a good day', inLanguage: false }
      ]
    }
  },
  {
    answer: {
      texts: [
        { ref: 't1', problems: [], corrected: null, inLanguage: true },
        { ref: 't2', problems: [], corrected: null, inLanguage: true }
      ]
    }
  }
]

/** The written posts in memory. */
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
    return Promise.resolve(this.posts.flatMap((post) => (post.generatedText === undefined ? [] : [post.generatedText])))
  }
}

let ids = 0
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

/** A run of Ann's bot whose search found one candidate, at the writing stage over memory. */
async function setUp(
  replies: FakeReply[],
  options: {
    withKey?: boolean
    language?: 'uk' | 'en'
    template?: object
    fixedSources?: FixedItemSources
    title?: string
    economyFixed?: readonly object[]
    trigger?: RunTrigger
    serviceHasRoom?: boolean
    /** An admin put the user's bots on the service's keys (task 13.21) */
    onServiceKeys?: boolean
    withoutDestinations?: boolean
    /** The template that a copy of a public bot keeps until a channel is connected (I-193) */
    keptTemplate?: object
    topics?: TopicGate
    review?: boolean
    /** The bot's own key of Gemini, beside the account's, and what the provider tells of it at the first request */
    ownKey?: { key: string; told?: ApiKeyState }
  } = {}
): Promise<{
  stage: WritingStage
  rewriter: RewritePosts
  facade: Runs
  bots: Bots
  runs: MemoryRuns
  runId: string
  posts: MemoryPosts
  model: FakeLanguageModel
  queue: RecordingQueue
  asked: unknown[][]
  items: MemoryItems
}> {
  const queue = new RecordingQueue()
  const bots = new Bots(new MemoryBots(), new BotSchedules(queue), clock, () => BOT_ID, largeLimits())
  const destinations = ownerConfiguration.destinations.map((destination) => ({
    ...destination,
    template: { ...destination.template, ...options.template }
  }))
  const topics = ownerConfiguration.topics.map((topic) =>
    topic.id === 'economy' && options.economyFixed !== undefined
      ? { ...topic, fixedItems: options.economyFixed }
      : topic
  )
  await bots.create(ANN, {
    name: 'News',
    configuration: botConfigurationSchema.parse({
      ...ownerConfiguration,
      language: options.language ?? 'uk',
      destinations: options.withoutDestinations === true ? [] : destinations,
      ...(options.keptTemplate !== undefined && {
        keptTemplates: [
          {
            network: 'telegram',
            template: { ...ownerConfiguration.destinations[0]?.template, ...options.keptTemplate }
          }
        ]
      }),
      reviewBeforePublishing: options.review === true,
      topics
    })
  })
  const runs = new MemoryRuns()
  const facade = new Runs(
    runs,
    bots,
    queue,
    clock,
    newId,
    { pauseAfterFailures: 3 },
    largeLimits({ runsPer24Hours: 5 }),
    new RecordingNotifier()
  )
  const started = await facade.runNow(ANN, BOT_ID)
  const runId = started.ok ? started.value.id : ''
  // A test run is started by its own route (21.4): here the started run is made one
  const made = runs.runs.get(runId)
  if (options.trigger !== undefined && made !== undefined) runs.runs.set(runId, { ...made, trigger: options.trigger })
  await facade.begin(runId, STAGE.Search)
  await facade.recordCandidates(runId, [
    {
      topicId: 'economy',
      query: 'курс',
      title: options.title ?? 'НБУ зберіг облікову ставку',
      link: 'https://example.com/rate',
      source: 'example.com',
      summary: 'Ставка — 15,5 %.',
      publishedAt: new Date('2026-12-12T08:00:00Z'),
      foundBy: ['tavily'],
      fate: 'found'
    }
  ])
  await facade.complete(runId, STAGE.Search)
  const store = new MemoryKeys()
  if (options.withKey !== false)
    await new ApiKeys(store, new FakeCipher(), keysAre(), clock, new RecordingNotifier()).save(ANN.id, 'gemini', KEY)
  const model = new FakeLanguageModel().reply(...replies)
  const posts = new MemoryPosts()
  const botKeys = new MemoryBotKeys(new Map([[BOT_ID, { userId: ANN.id, name: 'News' }]]))
  if (options.ownKey !== undefined)
    await new BotApiKeys(botKeys, new FakeCipher(), keysAre(), clock, new RecordingNotifier()).save(
      ANN.id,
      BOT_ID,
      'gemini',
      options.ownKey.key
    )
  const userKeys = new UserKeys(store, new FakeCipher(), new RecordingNotifier(), botKeys, {
    isOn: () => Promise.resolve(options.onServiceKeys ?? false)
  })
  const runKeys = new RunKeys(
    userKeys,
    { hasRoom: () => Promise.resolve(options.serviceHasRoom ?? true) },
    () => serviceRequests
  )
  const items = new MemoryItems()
  const records = new MemoryFixedItemRecords()
  const sources = options.fixedSources ?? NO_FIXED_ITEM_SOURCES
  const asked: unknown[][] = []
  const stage = new WritingStage(
    facade,
    bots,
    runKeys,
    {
      modelOf: (...args) => {
        asked.push(args)
        // What the provider tells of the key at its first request
        if (options.ownKey?.told !== undefined) void args[1]?.(options.ownKey.told)
        return model
      }
    },
    items,
    posts,
    sources,
    records,
    clock,
    newId,
    log,
    options.topics ?? OPEN_TOPIC_GATE
  )
  const rewriter = new RewritePosts(bots, runKeys, { modelOf: () => model }, items, posts, sources, records, clock, log)
  return { stage, rewriter, facade, bots, runs, runId, posts, model, queue, asked, items }
}

const serviceRequests = (): Promise<Response> => Promise.resolve(new Response('{}'))

describe('the writing stage', () => {
  it("asks the model with the user's own key, and a test run with the service's, which takes no item", async () => {
    const own = await setUp(KEPT)
    await own.stage.handle(own.runId, 1)
    expect(own.asked).toEqual([[KEY, expect.any(Function), undefined]])

    const test = await setUp(KEPT, { trigger: RUN_TRIGGER.Test })
    await test.stage.handle(test.runId, 1)

    expect(test.asked).toEqual([[SERVICE_KEY_HELD, undefined, serviceRequests]])
    expect(test.runs.runs.get(test.runId)?.state).toBe(RUN_STATE.Previewed)
    expect(test.posts.posts).not.toHaveLength(0)
    expect(test.items.items).toHaveLength(0)
    expect(test.queue.sent.map((job) => job.queue)).not.toContain('library')
  })

  it("asks the model with the service's key alone for a user on them, whatever keys they saved (13.21)", async () => {
    const service = await setUp(KEPT, { onServiceKeys: true, ownKey: { key: OWN_KEY } })

    await service.stage.handle(service.runId, 1)

    expect(service.asked).toEqual([[SERVICE_KEY_HELD, expect.any(Function), serviceRequests]])
    expect(service.runs.runs.get(service.runId)?.state).not.toBe(RUN_STATE.Failed)
    expect(JSON.stringify(service.asked)).not.toContain(KEY)
    expect(JSON.stringify(service.asked)).not.toContain(OWN_KEY)
  })

  it("asks the model with the bot's own key when it has one, and the account's otherwise", async () => {
    const own = await setUp(KEPT, { ownKey: { key: OWN_KEY } })
    await own.stage.handle(own.runId, 1)

    expect(own.asked.map(([key]) => key)).toEqual([OWN_KEY])
    expect(own.runs.runs.get(own.runId)?.state).not.toBe(RUN_STATE.Failed)
  })

  it.each([
    ['quota_used_up', 'its quota is used up'],
    ['invalid', 'it is invalid']
  ] as const)(
    "fails a run whose own key is %s with that key's reason, naming the provider and the bot, and never takes the account's",
    async (told, why) => {
      const failing = [{ failure: new LanguageModelFailed('Gemini answered with status 429') }] as FakeReply[]
      const { stage, runs, runId, asked } = await setUp(failing, { ownKey: { key: OWN_KEY, told } })

      await stage.handle(runId, 1)

      const failure = runs.runs.get(runId)
      expect(failure?.state).toBe(RUN_STATE.Failed)
      const error = (failure?.stages as { writing?: { error?: string } } | undefined)?.writing?.error ?? ''
      expect(error).toContain('Gemini refused the own key of the bot "News"')
      expect(error).toContain(why)
      expect(error).toContain('the key of the account is not used in its place')
      expect(error).not.toContain(OWN_KEY)
      // The account's key was never asked for
      expect(asked.map(([key]) => key)).toEqual([OWN_KEY])
    }
  )

  it.each([
    ['has no key with room', { serviceHasRoom: false }, []],
    ['runs out of keys on the way', {}, [{ failure: new ServiceKeysExhausted('gemini') }]]
  ])('fails a test run at once when the service %s', async (_name, options, replies) => {
    const { stage, runs, runId } = await setUp(replies as FakeReply[], { ...options, trigger: RUN_TRIGGER.Test })

    await stage.handle(runId, 1)

    expect(runs.runs.get(runId)).toMatchObject({
      state: RUN_STATE.Failed,
      stages: { writing: { error: 'the service has no key of gemini with room left' } }
    })
  })

  it('ends a test run whose writing the provider blocks as refused, which is kept and is no failure (record 0013)', async () => {
    const kept: string[] = []
    const topics: TopicGate = {
      ...OPEN_TOPIC_GATE,
      refusedByProvider: ({ userId }) => Promise.resolve(void kept.push(userId))
    }
    const blocked = [{ failure: new LanguageModelContentBlocked('refused by its rules') }] as FakeReply[]
    const test = await setUp(blocked, { trigger: RUN_TRIGGER.Test, topics })
    const own = await setUp(blocked, { topics })

    await test.stage.handle(test.runId, 1)
    await own.stage.handle(own.runId, 1)

    expect(test.runs.runs.get(test.runId)).toMatchObject({ state: RUN_STATE.Skipped, skipReason: 'provider' })
    expect(own.runs.runs.get(own.runId)?.state).toBe(RUN_STATE.Failed)
    expect(kept).toEqual([ANN.id])
  })

  it('writes, checks and renders the post of each destination by its template, and hands the run to the publishing', async () => {
    const { stage, runs, runId, posts, queue } = await setUp(KEPT)

    await stage.handle(runId, 1)

    expect(runs.runs.get(runId)).toMatchObject({ state: RUN_STATE.Writing, stages: { writing: { state: 'done' } } })
    const [post] = await new Writings(posts, new MemoryFixedItemRecords()).postsOf(runId)
    expect(post).toMatchObject({ runId, destinationId: 'main', botId: BOT_ID, generatedText: 'Гарного вам дня' })
    expect(JSON.stringify(post?.blocks)).toContain('НБУ зберіг облікову ставку')
    expect(JSON.stringify(post?.blocks)).toContain('💵')
    expect(queue.sent.map((job) => job.queue)).toEqual([
      'default.search',
      'default.writing',
      'default.publishing',
      'library'
    ])
    expect(queue.sent.at(-1)?.payload).toEqual({ task: 'find-outlets', runId })
    expect(runs.judged.get(runId)).toMatchObject([
      { position: 0, fate: 'taken', importance: 4, keptIn: { topicId: 'economy' } }
    ])
  })

  it('leaves the post waiting for review when the bot asks for it: the run ends, its post is kept for 24 hours, and no publishing is queued (task 24.1)', async () => {
    const { stage, runs, runId, posts, queue } = await setUp(KEPT, { review: true })

    await stage.handle(runId, 1)

    expect(runs.runs.get(runId)).toMatchObject({
      state: RUN_STATE.AwaitingReview,
      stages: { writing: { state: 'done' } },
      review: { state: 'waiting', expiresAt: new Date(clock.now().getTime() + 24 * 60 * 60 * 1000), edited: false }
    })
    expect(await new Writings(posts, new MemoryFixedItemRecords()).postsOf(runId)).toHaveLength(1)
    // The items it took count, so that the outlets are found: only the publishing is held back
    expect(queue.sent.map((job) => job.queue)).toEqual(['default.search', 'default.writing', 'library'])
  })

  it.each([RUN_TRIGGER.Test, RUN_TRIGGER.Preview, RUN_TRIGGER.ChannelTest])(
    'does not hold a %s run for review, whatever the bot asks (task 24.1)',
    async (trigger) => {
      const { stage, runs, runId } = await setUp(KEPT, { review: true, trigger })

      await stage.handle(runId, 1)

      expect(runs.runs.get(runId)?.state).not.toBe(RUN_STATE.AwaitingReview)
      expect(runs.runs.get(runId)?.review).toBeUndefined()
    }
  )

  it('keeps with the run why the footer line of a destination fell back (I-112)', async () => {
    const replies = [...KEPT.slice(0, 3), { failure: new LanguageModelFailed('no answer') }, KEPT[4] as FakeReply]
    const check = { answer: { texts: [{ ref: 't1', problems: [], corrected: null, inLanguage: true }] } }
    const { stage, runs, runId } = await setUp([...replies.slice(0, 4), check])

    await stage.handle(runId, 1)

    expect(runs.runs.get(runId)?.stages.writing.footerFallbacks).toEqual([
      { destinationId: 'main', reason: expect.stringContaining('no answer') as string }
    ])
  })

  it('does not list again as news the article that a search fixed item was filled from (I-111)', async () => {
    const economyFixed = [Object.fromEntries(Object.entries(aSearchFixedItem()).filter(([key]) => key !== 'topicId'))]
    const article = {
      title: 'Генштаб: втрати ворога за добу',
      link: 'https://www.example.com/losses/',
      source: 'Генштаб',
      summary: '900 осіб.',
      publishedAt: new Date('2026-12-12T08:00:00Z'),
      foundBy: ['tavily']
    }
    const fixedSources: FixedItemSources = {
      ...NO_FIXED_ITEM_SOURCES,
      searchOf: () => Promise.resolve({ search: () => Promise.resolve([article]) })
    }
    const answer = { answer: { ref: 'r1', values: { personnel: '900' } } }
    const { stage, facade, runs, runId, posts } = await setUp([answer, ...KEPT], { economyFixed, fixedSources })
    const [found] = await facade.candidatesOf(runId)
    if (found === undefined) throw new Error('no candidate')
    await facade.recordCandidates(runId, [
      found,
      { ...article, link: 'https://example.com/losses', topicId: 'economy', query: 'курс', fate: 'found' }
    ])

    await stage.handle(runId, 1)

    expect(runs.judged.get(runId)).toMatchObject([
      { position: 0, fate: 'taken' },
      { position: 1, fate: 'same_link' }
    ])
    const blocks = JSON.stringify((await new Writings(posts, new MemoryFixedItemRecords()).postsOf(runId))[0]?.blocks)
    expect(blocks).toContain('900')
    expect(blocks).not.toContain('Генштаб: втрати ворога за добу')
  })

  it("fills the bot's fixed items on their days through the guarded requests, and shows them in the post", async () => {
    at = new Date('2026-12-14T10:00:00Z')
    const sent: string[] = []
    const fixedSources: FixedItemSources = {
      ...NO_FIXED_ITEM_SOURCES,
      requests: {
        fetch: (spec) => {
          sent.push(spec.url)
          return Promise.resolve({ body: spec.url.includes('USD') ? '[{"rate": 41.2}]' : '[{"rate": 48.05}]' })
        },
        textAt: () => undefined
      }
    }
    const { stage, runId, posts } = await setUp(KEPT, { fixedSources })

    await stage.handle(runId, 1)

    at = new Date('2026-12-12T10:00:00Z')
    expect(sent).toHaveLength(2)
    expect(sent[0]).toContain('date=20261214')
    const [post] = await new Writings(posts, new MemoryFixedItemRecords()).postsOf(runId)
    expect(JSON.stringify(post?.blocks)).toContain('41,20')
    expect(JSON.stringify(post?.blocks)).toContain('48,05')
  })

  it('sends the data requests of a run once when the model is unavailable at the first try, and shows the items filled then in the post', async () => {
    at = new Date('2026-12-14T10:00:00Z')
    const sent: string[] = []
    const fixedSources: FixedItemSources = {
      ...NO_FIXED_ITEM_SOURCES,
      requests: {
        fetch: (spec) => {
          sent.push(spec.url)
          return Promise.resolve({ body: spec.url.includes('USD') ? '[{"rate": 41.2}]' : '[{"rate": 48.05}]' })
        },
        textAt: () => undefined
      }
    }
    const replies = [{ failure: new LanguageModelUnavailable('overloaded') }, ...KEPT]
    const { stage, runId, posts } = await setUp(replies, { fixedSources })

    await expect(stage.handle(runId, 1)).rejects.toThrow(PassingFailure)
    at = new Date('2026-12-15T00:30:00Z')
    await stage.handle(runId, 1)

    at = new Date('2026-12-12T10:00:00Z')
    expect(sent).toHaveLength(2)
    const [post] = await new Writings(posts, new MemoryFixedItemRecords()).postsOf(runId)
    expect(JSON.stringify(post?.blocks)).toContain('41,20')
    expect(JSON.stringify(post?.blocks)).toContain('48,05')
  })

  it('ends the run rejected when the selection keeps nothing', async () => {
    const out = {
      items: [
        { ref: 'c1', verdict: 'out_of_scope', topicId: null, partId: null, importance: null, excludedGroup: null }
      ]
    }
    const { stage, runs, runId, posts } = await setUp([{ answer: out }])

    await stage.handle(runId, 1)

    expect(runs.runs.get(runId)?.state).toBe(RUN_STATE.Rejected)
    expect(posts.posts).toEqual([])
    expect(runs.judged.get(runId)).toEqual([{ position: 0, fate: 'out_of_scope' }])
  })

  it('writes no post for a destination whose check leaves no item in Ukrainian', async () => {
    const wrong = { texts: [{ ref: 't1', problems: ['англійською'], corrected: null, inLanguage: false }] }
    const replies = [
      ...KEPT.slice(0, 4),
      { answer: { ...wrong, texts: [...wrong.texts, { ref: 't2', problems: [], corrected: null, inLanguage: true }] } },
      { answer: wrong }
    ]
    const { stage, runs, runId, posts } = await setUp(replies)

    await stage.handle(runId, 1)

    expect(posts.posts).toEqual([])
    expect(runs.runs.get(runId)?.stages.writing.state).toBe('done')
  })

  it('checks a post in English by the rules of English, and writes one without what the model failed to write', async () => {
    const replies = [
      ...KEPT.slice(0, 2),
      { failure: new LanguageModelFailed('no answer') },
      KEPT[3] as FakeReply,
      ...ENGLISH_CHECK
    ]
    const { stage, posts, runId, model } = await setUp(replies, { language: 'en' })

    await stage.handle(runId, 1)

    expect(posts.posts).toHaveLength(1)
    expect(model.requests).toHaveLength(6)
    expect(model.requests[4]?.instruction).toContain('published strictly in English')
    // The Ukrainian title of the candidate and the footer's line are translated, so the post is wholly in English (I-86)
    expect(JSON.stringify(posts.posts[0]?.blocks)).toContain('The bank kept its rate')
    expect(JSON.stringify(posts.posts[0]?.blocks)).not.toMatch(/Гарного/)
  })

  it('writes the summary and the media of a template with no generated line, in English', async () => {
    const template = {
      summary: { text: 'Коротко', style: 'italic' },
      footer: [{ text: '#news', style: 'plain' }],
      media: { kind: 'photo', url: 'https://example.com/a.jpg' }
    }
    const writing = {
      answer: {
        items: [{ ref: 'i1', emoji: '💵', numbers: [], dates: [] }],
        summary: { text: 'Ставку зберегли', numbers: [], dates: [] }
      }
    }
    const { stage, posts, runId } = await setUp([...KEPT.slice(0, 2), writing, ...ENGLISH_CHECK], {
      language: 'en',
      template
    })

    await stage.handle(runId, 1)

    expect(posts.posts[0]).toMatchObject({ media: { kind: 'photo' } })
    expect(posts.posts[0]).not.toHaveProperty('generatedText')
    // The summary the model wrote is checked with the title, and shown as the check corrected it
    expect(JSON.stringify(posts.posts[0]?.blocks)).toContain('Have a good day')
    expect(JSON.stringify(posts.posts[0]?.blocks)).not.toContain('Ставку зберегли')
  })

  it('marks the dates and amounts of a title that the check translated in the new text, with no request more (I-95)', async () => {
    const replies = [
      ...KEPT.slice(0, 2),
      { answer: { items: [{ ref: 'i1', emoji: '💵', numbers: ['15,5 %'], dates: ['21 грудня'] }], summary: null } },
      KEPT[3] as FakeReply,
      {
        answer: {
          texts: [
            {
              ref: 't1',
              problems: ['Ukrainian'],
              corrected: 'The bank keeps 15.5% until 21 December',
              inLanguage: false,
              numbers: ['15.5%'],
              dates: ['21 December']
            },
            { ref: 't2', problems: ['Ukrainian'], corrected: 'Have a good day', inLanguage: false }
          ]
        }
      },
      ENGLISH_CHECK[1] as FakeReply
    ]
    const { stage, posts, runId, model } = await setUp(replies, {
      language: 'en',
      title: 'Банк залишає 15,5 % до 21 грудня'
    })

    await stage.handle(runId, 1)

    const written = JSON.stringify(posts.posts[0]?.blocks)
    expect(written).toContain('<code>15.5%</code>')
    expect(written).toContain('<u>21 December</u>')
    expect(model.requests).toHaveLength(6)
  })

  it('keeps the highlights of a title that the check leaves as it is (I-95)', async () => {
    const replies = [
      ...KEPT.slice(0, 2),
      { answer: { items: [{ ref: 'i1', emoji: '💵', numbers: ['15,5 %'], dates: ['21 грудня'] }], summary: null } },
      ...KEPT.slice(3)
    ]
    const { stage, posts, runId } = await setUp(replies, { title: 'Банк залишає 15,5 % до 21 грудня' })

    await stage.handle(runId, 1)

    const written = JSON.stringify(posts.posts[0]?.blocks)
    expect(written).toContain('<code>15,5 %</code>')
    expect(written).toContain('<u>21 грудня</u>')
  })

  it('publishes the post without what the model writes when the model is unavailable for it (I-108)', async () => {
    const replies = [...KEPT.slice(0, 2), { failure: new LanguageModelUnavailable('overloaded') }, ...KEPT.slice(3)]
    const { stage, runs, runId, posts } = await setUp(replies)

    await stage.handle(runId, 1)

    expect(runs.runs.get(runId)?.stages.writing.state).toBe('done')
    expect(await new Writings(posts, new MemoryFixedItemRecords()).postsOf(runId)).toHaveLength(1)
    expect(JSON.stringify(posts.posts[0]?.blocks)).not.toContain('💵')
  })

  /** The wait the queue is asked for before the next try. */
  const waitOf = (tried: Promise<void>): Promise<number | undefined> =>
    tried.then(
      () => undefined,
      (error: unknown) => (error as PassingFailure).retryAfterMs
    )
  const unavailable = { failure: new LanguageModelUnavailable('overloaded') }
  const MINUTE = 60_000

  it('tries again about 10 and 25 minutes after the first failure, and then fails saying how many later tries it made (I-55)', async () => {
    const { stage, runs, runId } = await setUp([unavailable, unavailable, unavailable])

    expect(await waitOf(stage.handle(runId, 1))).toBe(10 * MINUTE)
    expect(await waitOf(stage.handle(runId, 2))).toBe(15 * MINUTE)
    await stage.handle(runId, 3)

    expect(runs.runs.get(runId)?.stages.writing.error).toMatch(/overloaded, later tries made: 2$/)
  })

  it.each([
    // The bot runs at 07:00 and 16:00 in Kyiv, so the next run after 13:45 UTC starts at 14:00 UTC
    ['the second would start at the next run', '2026-12-12T13:45:00Z', 1],
    ['even the first would', '2026-12-12T13:55:00Z', 0]
  ])('makes no later try at or after the next scheduled run: %s (I-55)', async (_case, startedAt, made) => {
    const before = at
    at = new Date(startedAt)
    const { stage, runs, runId } = await setUp([unavailable, unavailable])

    for (let attempt = 1; attempt <= made; attempt += 1) {
      expect(await waitOf(stage.handle(runId, attempt))).toBe(10 * MINUTE)
      at = new Date(at.getTime() + 10 * MINUTE)
    }
    await stage.handle(runId, made + 1)

    const run = runs.runs.get(runId)
    expect(run?.state).toBe('failed')
    expect(run?.stages.writing.error).toContain('overloaded')
    expect(run?.stages.writing.error?.includes('later tries made')).toBe(made > 0)
    at = before
  })

  it('writes a test run of a bot with no channel by the template a new channel gets (record 0013)', async () => {
    const { stage, posts, runId, runs, queue } = await setUp(
      [...KEPT.slice(0, 3), { answer: { texts: [{ ref: 't1', problems: [], corrected: null, inLanguage: true }] } }],
      {
        trigger: 'test',
        withoutDestinations: true
      }
    )

    await stage.handle(runId, 1)

    expect(posts.posts.map(({ destinationId }) => destinationId)).toEqual(['test-post'])
    expect(JSON.stringify(posts.posts[0]?.blocks)).toContain('Головне за')
    expect(runs.runs.get(runId)?.state).toBe('previewed')
    expect(queue.sent.map((job) => job.queue)).toContain('default.test-posts')
  })

  it("writes a test run of a copy of a public bot by the author's template that the copy keeps (I-193)", async () => {
    const { stage, posts, runId } = await setUp(
      [...KEPT.slice(0, 3), { answer: { texts: [{ ref: 't1', problems: [], corrected: null, inLanguage: true }] } }],
      {
        trigger: 'test',
        withoutDestinations: true,
        keptTemplate: { header: { text: 'Дайджест автора за {date}', style: 'bold' }, footer: [] }
      }
    )

    await stage.handle(runId, 1)

    expect(posts.posts.map(({ destinationId }) => destinationId)).toEqual(['test-post'])
    expect(JSON.stringify(posts.posts[0]?.blocks)).toContain('Дайджест автора за')
    expect(JSON.stringify(posts.posts[0]?.blocks)).not.toContain('Головне за')
  })

  it('writes one post for a test run of a bot with several channels', async () => {
    const { stage, posts, runId } = await setUp(KEPT, { trigger: 'test' })

    await stage.handle(runId, 1)

    expect(posts.posts).toHaveLength(1)
  })

  it('tries a test run again after a minute and then three, not hours (record 0013)', async () => {
    const { stage, runs, runId } = await setUp([unavailable, unavailable, unavailable], { trigger: 'test' })

    expect(await waitOf(stage.handle(runId, 1))).toBe(MINUTE)
    expect(runs.runs.get(runId)?.stages.writing.busy).toBe(true)
    expect(await waitOf(stage.handle(runId, 2))).toBe(3 * MINUTE)
    await stage.handle(runId, 3)

    expect(runs.runs.get(runId)?.state).toBe('failed')
  })

  it('still tries again when the next scheduled run cannot be read', async () => {
    const { stage, runId } = await setUp([unavailable])
    const schedule = jest.spyOn(Bots.prototype, 'nextScheduledRunAfter').mockRejectedValueOnce(new Error('store down'))

    expect(await waitOf(stage.handle(runId, 1))).toBe(10 * MINUTE)
    schedule.mockRestore()
  })

  it('leaves an unavailable model to the queue to try again, and fails the run at the last try', async () => {
    const unavailable = { failure: new LanguageModelUnavailable(`overloaded ${KEY}`) }
    const { stage, runs, runId } = await setUp([unavailable, unavailable])

    await expect(stage.handle(runId, 1)).rejects.toThrow(PassingFailure)
    await stage.handle(runId, 3)

    const run = runs.runs.get(runId)
    expect(run).toMatchObject({ state: 'failed', stages: { writing: { state: 'failed', attempts: 2 } } })
    expect(run?.stages.writing.error).not.toContain(KEY)
  })

  it('records how far the candidates came when the model fails on the way, and goes on when the records fail', async () => {
    const cut = await setUp([KEPT[0] as FakeReply, { failure: new LanguageModelFailed('no answer') }])
    await cut.stage.handle(cut.runId, 1)
    expect(cut.runs.judged.get(cut.runId)).toMatchObject([
      { position: 0, fate: 'kept', keptIn: { topicId: 'economy' } }
    ])

    const unrecorded = await setUp(KEPT)
    unrecorded.runs.judgeCandidates = () => Promise.reject(new Error('the store is down'))
    await unrecorded.stage.handle(unrecorded.runId, 1)
    expect(unrecorded.posts.posts).toHaveLength(1)
  })

  it('fails the run at once for a malformed answer, and for a user with no key of Gemini', async () => {
    const malformed = await setUp([{ answer: { items: 'nonsense' } }])
    await malformed.stage.handle(malformed.runId, 1)
    expect(malformed.runs.runs.get(malformed.runId)?.stages.writing.error).toContain('the language model failed')

    const keyless = await setUp([], { withKey: false })
    await keyless.stage.handle(keyless.runId, 1)
    expect(keyless.runs.runs.get(keyless.runId)?.stages.writing.error).toBe("the bot's user has no key of Gemini")
  })

  it('fails a run whose configuration is gone, and does nothing for a run not at this stage', async () => {
    const { stage, runs, runId } = await setUp([])
    const run = runs.runs.get(runId)
    if (run) runs.runs.set(runId, { ...run, botVersion: 9 })

    await stage.handle(runId, 1)
    await stage.handle(runId, 1)

    expect(runs.runs.get(runId)?.stages.writing.error).toBe('the run has no configuration or window')
  })

  it("takes its group's writing jobs from the queue", async () => {
    const { stage, runs, runId, queue } = await setUp(KEPT)
    await new WritingStageConsumer(queue, stage, 'default', ONE_JOB_A_STAGE).onApplicationBootstrap()

    await queue.runPending()

    expect(runs.runs.get(runId)?.stages.writing.state).toBe('done')
  })
})

describe('the models of a run', () => {
  it("are Gemini's, with a second model when one is named", () => {
    const settings = { apiUrl: 'http://localhost:9', model: 'first', fallbackModel: 'second' }

    expect(new GeminiModels(settings, log, clock).modelOf(KEY)).toBeInstanceOf(LanguageModelWithFallback)
    expect(new GeminiModels({ ...settings, fallbackModel: undefined }, log, clock).modelOf(KEY)).toBeInstanceOf(
      LanguageModelWithFallback
    )
  })
})

describe('writing a post again for a resend (I-110)', () => {
  const written = [...KEPT, KEPT[2] as FakeReply, KEPT[4] as FakeReply]
  const stored = async (rewriter: Awaited<ReturnType<typeof setUp>>): Promise<StoredRun> => {
    await rewriter.stage.handle(rewriter.runId, 1)
    const run = await rewriter.facade.find(rewriter.runId)
    if (run === null) throw new Error('no run')
    return run
  }

  it('builds it from the stored stories, with the stored footer line and no request for a new one', async () => {
    const test = await setUp(written)
    const run = await stored(test)

    const outcome = await test.rewriter.rewrite(run, true)

    expect(outcome).toMatchObject({ rejected: [] })
    expect(test.model.requests).toHaveLength(KEPT.length + 2)
    const posts = await new Writings(test.posts, new MemoryFixedItemRecords()).postsOf(run.id)
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({ destinationId: 'main', generatedText: 'Гарного вам дня' })
    expect(JSON.stringify(posts[0]?.blocks)).toContain('НБУ зберіг облікову ставку')
  })

  it('names the destinations the language check left nothing for', async () => {
    const foreign = {
      answer: {
        texts: [
          { ref: 't1', problems: ['Russian'], corrected: null, inLanguage: false },
          { ref: 't2', problems: [], corrected: null, inLanguage: true }
        ]
      }
    }
    const test = await setUp([...KEPT, KEPT[2] as FakeReply, foreign, foreign])
    const run = await stored(test)

    expect(await test.rewriter.rewrite(run, true)).toMatchObject({ rejected: ['main'] })
    expect(await new Writings(test.posts, new MemoryFixedItemRecords()).postsOf(run.id)).toEqual([])
  })

  it('says why a run of a key that names none could not be written again', async () => {
    const test = await setUp([...KEPT, KEPT[2] as FakeReply])
    const run = await stored(test)
    const unavailable = {
      modelOf: () => ({ generateStructured: () => Promise.reject(new LanguageModelUnavailable('busy')) })
    }
    const rewriter = new RewritePosts(
      test.bots,
      { open: () => Promise.resolve({ key: SERVICE_KEY_HELD, fetch: serviceRequests }) },
      unavailable,
      test.items,
      test.posts,
      NO_FIXED_ITEM_SOURCES,
      new MemoryFixedItemRecords(),
      clock,
      log
    )

    expect(await rewriter.rewrite(run, true)).toMatchObject({ passing: true })
  })

  it('says that no key of the service has room for a user on them, and does not pass (13.21)', async () => {
    const exhausted = { failure: new ServiceKeysExhausted('gemini') }
    const test = await setUp([...KEPT, KEPT[2] as FakeReply, exhausted])
    const run = await stored(test)

    expect(await test.rewriter.rewrite(run, true)).toEqual({
      failed: 'the service has no key of gemini with room left',
      passing: false
    })
    expect(await new Writings(test.posts, new MemoryFixedItemRecords()).postsOf(run.id)).toHaveLength(1)
  })

  it('says why it could not, and whether that may pass, keeping the post as it was', async () => {
    const unavailable = { failure: new LanguageModelUnavailable('overloaded') }
    const test = await setUp([...KEPT, KEPT[2] as FakeReply, unavailable, unavailable])
    const run = await stored(test)

    expect(await test.rewriter.rewrite(run, true)).toMatchObject({ passing: true })
    expect(await new Writings(test.posts, new MemoryFixedItemRecords()).postsOf(run.id)).toHaveLength(1)

    const keyless = await setUp([], { withKey: false })
    const other = await keyless.facade.find(keyless.runId)
    if (other === null) throw new Error('no run')
    expect(await keyless.rewriter.rewrite(other, true)).toEqual({
      failed: "the bot's user has no key of Gemini",
      passing: false
    })
    expect(await keyless.rewriter.rewrite({ ...other, userId: ANN.id, botVersion: 99 }, true)).toMatchObject({
      passing: false
    })
  })
})

describe('writing a post again after the bot changed (I-110)', () => {
  const summaryless = [KEPT[2] as FakeReply, KEPT[4] as FakeReply]
  const written = async (test: Awaited<ReturnType<typeof setUp>>): Promise<StoredRun> => {
    await test.stage.handle(test.runId, 1)
    const run = await test.facade.find(test.runId)
    if (run === null) throw new Error('no run')
    return run
  }
  const change = async (bots: Bots, changes: (configuration: BotConfiguration) => BotConfiguration): Promise<void> => {
    const bot = await bots.read(ANN, BOT_ID)
    if (!bot.ok) throw new Error('no bot')
    const configuration = changes(bot.value.configuration)
    const saved = await bots.update(ANN, BOT_ID, { version: bot.value.version, configuration })
    if (!saved.ok) throw new Error('the bot was not saved')
  }

  it("keeps the run's topics when a story has lost its own, and writes for a destination added since", async () => {
    const test = await setUp([...KEPT, ...summaryless, ...summaryless])
    const run = await written(test)
    await change(test.bots, (configuration) => ({
      ...configuration,
      topics: configuration.topics.filter((topic) => topic.id !== 'economy'),
      destinations: [
        ...configuration.destinations,
        ...configuration.destinations.map((destination) => ({ ...destination, id: 'second', channel: '@second' }))
      ]
    }))

    expect(await test.rewriter.rewrite(run, true)).toMatchObject({ rejected: [] })

    const posts = await new Writings(test.posts, new MemoryFixedItemRecords()).postsOf(run.id)
    expect(posts.map((post) => [post.destinationId, post.generatedText])).toEqual([
      ['main', 'Гарного вам дня'],
      ['second', 'Гарного вам дня']
    ])
    expect(JSON.stringify(posts[0]?.blocks)).toContain('НБУ зберіг облікову ставку')
  })

  it("is sent by the run's settings when the bot is gone, and says why when the run has nothing to write from", async () => {
    const test = await setUp(KEPT)
    const run = await written(test)
    await test.bots.delete(ANN, BOT_ID)

    expect(await test.rewriter.rewrite({ ...run, id: 'another' }, true)).toEqual({
      failed: 'the news of the post are not stored',
      passing: false
    })
    expect(await test.rewriter.rewrite({ ...run, timeWindow: undefined }, false)).toMatchObject({ passing: false })
  })

  it('does not show the article that a search fixed item, filled anew, was filled from (I-111)', async () => {
    const article = {
      title: 'НБУ зберіг облікову ставку',
      link: 'https://example.com/rate',
      source: 'example.com',
      summary: 'Ставка — 15,5 %.',
      publishedAt: new Date('2026-12-12T08:00:00Z'),
      foundBy: ['tavily']
    }
    const fixedSources: FixedItemSources = {
      ...NO_FIXED_ITEM_SOURCES,
      searchOf: () => Promise.resolve({ search: () => Promise.resolve([article]) })
    }
    const answer = { answer: { ref: 'r1', values: { personnel: '900' } } }
    const check = { answer: { texts: [{ ref: 't1', problems: [], corrected: null, inLanguage: true }] } }
    const test = await setUp([...KEPT, answer, check], { fixedSources })
    const run = await written(test)
    const fixedItem = Object.fromEntries(Object.entries(aSearchFixedItem()).filter(([key]) => key !== 'topicId'))
    await change(test.bots, (configuration) =>
      botConfigurationSchema.parse({
        ...configuration,
        topics: configuration.topics.map((topic) =>
          topic.id === 'economy' ? { ...topic, fixedItems: [fixedItem] } : topic
        )
      })
    )

    expect(await test.rewriter.rewrite(run, true)).toMatchObject({ rejected: [] })

    const blocks = JSON.stringify(
      (await new Writings(test.posts, new MemoryFixedItemRecords()).postsOf(run.id))[0]?.blocks
    )
    expect(blocks).toContain('900')
    expect(blocks).not.toContain('НБУ зберіг облікову ставку')
  })

  it('keeps the posts when the bot has no destination left to write for', async () => {
    const test = await setUp(KEPT)
    const run = await written(test)
    await change(test.bots, (configuration) => ({ ...configuration, destinations: [] }))

    expect(await test.rewriter.rewrite(run, true)).toEqual({ failed: 'the bot has no destination', passing: false })
    expect(await new Writings(test.posts, new MemoryFixedItemRecords()).postsOf(run.id)).toHaveLength(1)
  })

  it('keeps the posts when every channel is off now', async () => {
    const test = await setUp(KEPT)
    const run = await written(test)
    await change(test.bots, (configuration) => ({
      ...configuration,
      destinations: configuration.destinations.map((destination) => ({ ...destination, mode: 'off' as const }))
    }))

    expect(await test.rewriter.rewrite(run, true)).toEqual({
      failed: 'the bot has no channel to send to',
      passing: false
    })
    expect(await new Writings(test.posts, new MemoryFixedItemRecords()).postsOf(run.id)).toHaveLength(1)
  })

  it('keeps the post on a refusal of the model, and passes on a failure of the store', async () => {
    const refused = { failure: new LanguageModelFailed('the check is refused') }
    const test = await setUp([...KEPT, KEPT[2] as FakeReply, refused, ...summaryless])
    const run = await written(test)

    expect(await test.rewriter.rewrite(run, true)).toMatchObject({ passing: false })
    test.posts.replace = () => Promise.reject(new Error('the store is down'))
    await expect(test.rewriter.rewrite(run, true)).rejects.toThrow('the store is down')
  })
})
