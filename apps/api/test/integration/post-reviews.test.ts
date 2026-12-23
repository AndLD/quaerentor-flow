import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  apiErrorSchema,
  botSchema,
  queuedSchema,
  reviewPreviewSchema,
  runDetailSchema,
  runSchema,
  stageQueue,
  type Bot
} from '@quaerentor/contracts'
import { RUN_STATE, STAGE } from '@quaerentor/kernel'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { RUNS, type Runs } from '@quaerentor/modules/runs'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { testServices } from '../support/services.js'
import { createTestDatabase } from './support/test-database.js'

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>
const HOUR = 60 * 60 * 1000

describe("the API's review of a post before it is published (task 24.1)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let ANN: SignedInUser
  let BOB: SignedInUser
  let ADMIN: SignedInUser
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const now = new Date('2026-12-12T10:00:00Z')

  async function call(
    method: string,
    path: string,
    body?: unknown,
    user: SignedInUser = ANN
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: user.cookie },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  const code = (answer: { body: unknown }): string => apiErrorSchema.parse(answer.body).code

  /** A bot that asks for a review, and a run of it whose post waits, as its writing stage leaves it. */
  async function waitingRun(bot: Bot): Promise<string> {
    const runs = app.get<Runs>(RUNS)
    const started = await runs.runNow({ id: ANN.id, language: 'en', timeZone: 'UTC' }, bot.id)
    if (!started.ok) throw new Error(`the run did not start: ${started.error}`)
    const runId = started.value.id
    await runs.begin(runId, STAGE.Search)
    await runs.complete(runId, STAGE.Search)
    await runs.begin(runId, STAGE.Writing)
    await database.writtenPost.create({
      data: {
        runId,
        destinationId: 'main',
        botId: bot.id,
        blocks: [
          { kind: 'lines', lines: ['<b>News</b>'] },
          { kind: 'quote', heading: '<b>Economy</b>', lines: ['First'] }
        ],
        createdAt: now
      }
    })
    await runs.complete(runId, STAGE.Writing, RUN_STATE.AwaitingReview, undefined, bot.configuration.reviewRules)
    return runId
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_post_reviews')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, queue, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    ANN = await signedIn(url, cognito, 'ann@example.com')
    await raiseLimits(database, ANN.id)
    BOB = await signedIn(url, cognito, 'bob@example.com')
    ADMIN = await signedInWithSecondFactor(url, cognito, 'admin@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('admin@example.com')).ok).toBe(true)
  })

  beforeEach(async () => {
    await database.delivery.deleteMany()
    await database.writtenPost.deleteMany()
    await database.run.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  const botOf = async (reviewRules?: unknown): Promise<Bot> =>
    botSchema.parse(
      (
        await call('POST', '/bots', {
          name: 'News',
          configuration: { ...owner, reviewBeforePublishing: true, ...(reviewRules !== undefined && { reviewRules }) }
        })
      ).body
    )

  it('keeps the switch with the bot’s settings, off for a bot that does not name it', async () => {
    const asked = botSchema.parse((await call('POST', '/bots', { name: 'Own', configuration: owner })).body)
    const wanted = await botOf()

    expect(asked.configuration.reviewBeforePublishing).toBe(false)
    expect(wanted.configuration.reviewBeforePublishing).toBe(true)
  })

  it('shows a waiting run, its blocks and its time to its user alone, and its admin no blocks', async () => {
    const bot = await botOf()
    const runId = await waitingRun(bot)
    const path = `/bots/${bot.id}/runs/${runId}`

    const detail = runDetailSchema.parse((await call('GET', path)).body)

    expect(detail.run).toMatchObject({ state: 'awaiting_review', review: { state: 'waiting', edited: false } })
    expect(Date.parse(detail.run.review?.expiresAt ?? '') - Date.now()).toBeGreaterThan(23 * HOUR)
    expect(detail.posts).toEqual([
      expect.objectContaining({
        destinationId: 'main',
        state: 'pending',
        blocks: [
          { kind: 'lines', lines: ['<b>News</b>'] },
          { kind: 'quote', heading: '<b>Economy</b>', lines: ['First'] }
        ]
      })
    ])
    expect((await call('GET', path, undefined, BOB)).status).toBe(404)
    const seen = runDetailSchema.parse(
      (await call('GET', `/admin/bots/${bot.id}/runs/${runId}`, undefined, ADMIN)).body
    )
    expect(seen.run.review?.state).toBe('waiting')
    expect(seen.posts[0]).not.toHaveProperty('blocks')
  })

  it('refuses another user and an admin, who is no more than another user here, and changes nothing', async () => {
    const bot = await botOf()
    const runId = await waitingRun(bot)
    const path = `/bots/${bot.id}/runs/${runId}/review`

    for (const user of [BOB, ADMIN]) {
      expect((await call('POST', `${path}/publish`, { edits: [] }, user)).status).toBe(404)
      expect((await call('POST', `${path}/discard`, undefined, user)).status).toBe(404)
    }
    expect((await call('POST', `/bots/${bot.id}/runs/not-a-run/review/publish`, { edits: [] })).status).toBe(404)
    expect(await database.runReview.findUniqueOrThrow({ where: { runId } })).toMatchObject({ state: 'waiting' })
  })

  it('publishes once: the publishing is queued, and a second press is told it was decided', async () => {
    const bot = await botOf()
    const runId = await waitingRun(bot)
    const path = `/bots/${bot.id}/runs/${runId}/review`
    const jobs: string[] = []
    await queue.consume(stageQueue(STAGE.Publishing), ({ payload }) => {
      jobs.push(payload.runId)
      return Promise.resolve()
    })

    const first = await call('POST', `${path}/publish`, {
      edits: [
        {
          destinationId: 'main',
          blocks: [
            { kind: 'lines', lines: ['<b>News</b>', 'Added'] },
            { kind: 'quote', heading: '<b>Economy</b>', lines: ['First'] }
          ]
        }
      ]
    })
    const second = await call('POST', `${path}/publish`, { edits: [] })
    const discard = await call('POST', `${path}/discard`)
    await queue.runPending()

    expect(queuedSchema.parse(first.body)).toEqual({ queued: true })
    expect([second.status, code(second)]).toEqual([409, 'review_decided'])
    expect([discard.status, code(discard)]).toEqual([409, 'review_decided'])
    expect(jobs).toEqual([runId])
    expect(await database.runReview.findUniqueOrThrow({ where: { runId } })).toMatchObject({
      state: 'published',
      edited: true,
      decidedBy: ANN.id
    })
  })

  it('refuses text that the network would read differently, a post with no text, and a body that names more', async () => {
    const bot = await botOf()
    const runId = await waitingRun(bot)
    const path = `/bots/${bot.id}/runs/${runId}/review/publish`
    const blocks = (...lines: string[]): unknown[] => [
      { kind: 'lines', lines },
      { kind: 'quote', heading: '<b>Economy</b>', lines: ['First'] }
    ]

    for (const bad of ['<script>x</script>', 'a < b', '<a href="javascript:x">x</a>', '<b>open']) {
      const refused = await call('POST', path, { edits: [{ destinationId: 'main', blocks: blocks(bad) }] })
      expect([refused.status, code(refused)]).toEqual([422, 'review_edit_refused'])
    }
    const unknown = await call('POST', path, { edits: [{ destinationId: 'nowhere', blocks: [] }] })
    const extra = await call('POST', path, { edits: [], publishNow: true })
    expect(code(unknown)).toBe('review_edit_refused')
    expect([extra.status, code(extra)]).toEqual([400, 'validation_failed'])
    expect(await database.runReview.findUniqueOrThrow({ where: { runId } })).toMatchObject({ state: 'waiting' })
  })

  it('discards a post: the run ends discarded, and nothing is queued', async () => {
    const bot = await botOf()
    const runId = await waitingRun(bot)

    const discarded = runSchema.parse((await call('POST', `/bots/${bot.id}/runs/${runId}/review/discard`)).body)

    expect(discarded).toMatchObject({ id: runId, state: 'discarded', review: { state: 'discarded' } })
    expect(discarded.review?.decidedBy).toBe(ANN.id)
    const again = await call('POST', `/bots/${bot.id}/runs/${runId}/review/publish`, { edits: [] })
    expect([again.status, code(again)]).toEqual([409, 'review_decided'])
  })

  it('refuses a publish when none of the channels the post was built for is live now', async () => {
    const bot = await botOf()
    const runId = await waitingRun(bot)
    const saved = await call('PUT', `/bots/${bot.id}`, {
      version: bot.version,
      configuration: {
        ...bot.configuration,
        destinations: bot.configuration.destinations.map((destination) => ({ ...destination, mode: 'off' }))
      }
    })
    expect(saved.status).toBe(200)

    const refused = await call('POST', `/bots/${bot.id}/runs/${runId}/review/publish`, { edits: [] })

    expect([refused.status, code(refused)]).toEqual([409, 'review_no_live_channel'])
    expect(await database.runReview.findUniqueOrThrow({ where: { runId } })).toMatchObject({ state: 'waiting' })
  })

  it('previews the messages of a post with the text left so far, for its user alone, and changes nothing', async () => {
    const bot = await botOf()
    const runId = await waitingRun(bot)
    const path = `/bots/${bot.id}/runs/${runId}/review/preview`
    const edit = (...lines: string[]): unknown => ({
      edits: [
        {
          destinationId: 'main',
          blocks: [
            { kind: 'lines', lines },
            { kind: 'quote', heading: '<b>Economy</b>', lines: ['First'] }
          ]
        }
      ]
    })

    const shown = reviewPreviewSchema.parse((await call('POST', path, edit('<b>Mine</b>'))).body)
    const refused = await call('POST', path, edit('a < b'))

    expect(shown.posts[0]?.messages[0]?.body).toContain('<b>Mine</b>')
    expect([refused.status, code(refused)]).toEqual([422, 'review_edit_refused'])
    for (const user of [BOB, ADMIN]) expect((await call('POST', path, { edits: [] }, user)).status).toBe(404)
    expect(await database.runReview.findUniqueOrThrow({ where: { runId } })).toMatchObject({ state: 'waiting' })
  })

  describe('the rules of the wait (task 24.4)', () => {
    const rules = { waitHours: 24, noExpiry: false, atEnd: 'drop', freeItems: false }

    it('keeps a day, then dropped, the items kept, for a bot that does not name them, and what a bot names, for each bot', async () => {
      const plain = botSchema.parse((await call('POST', '/bots', { name: 'Own', configuration: owner })).body)
      const chosen = await botOf({ waitHours: 6, noExpiry: false, atEnd: 'publish', freeItems: false })

      expect(plain.configuration.reviewRules).toEqual(rules)
      expect(chosen.configuration.reviewRules).toEqual({
        waitHours: 6,
        noExpiry: false,
        atEnd: 'publish',
        freeItems: false
      })
      const read = botSchema.parse((await call('GET', `/bots/${chosen.id}`)).body)
      expect(read.configuration.reviewRules.atEnd).toBe('publish')
    })

    it('refuses the choices that do not fit together, and a time out of range, with the reason', async () => {
      for (const [bad, field] of [
        [{ ...rules, noExpiry: true, atEnd: 'publish' }, 'reviewRules.noExpiry'],
        [{ ...rules, noExpiry: true, freeItems: true }, 'reviewRules.noExpiry'],
        [{ ...rules, atEnd: 'publish', freeItems: true }, 'reviewRules.freeItems'],
        [{ ...rules, waitHours: 0 }, 'reviewRules.waitHours'],
        [{ ...rules, waitHours: 169 }, 'reviewRules.waitHours']
      ] as const) {
        const refused = await call('POST', '/bots', {
          name: 'Bad',
          configuration: { ...owner, reviewBeforePublishing: true, reviewRules: bad }
        })
        expect([refused.status, code(refused)]).toEqual([400, 'validation_failed'])
        expect(JSON.stringify(refused.body)).toContain(field)
      }
    })

    it('shows the rules a post waits under with it, until when or with no end, and changes none of a post that waits when the bot’s settings change', async () => {
      const bot = await botOf({ waitHours: 2, noExpiry: false, atEnd: 'drop', freeItems: true })
      const noEnd = await botOf({ waitHours: 3, noExpiry: true, atEnd: 'drop', freeItems: false })
      const runId = await waitingRun(bot)
      const waitsOn = await waitingRun(noEnd)
      await call('PUT', `/bots/${bot.id}`, {
        name: 'News',
        version: bot.version,
        configuration: { ...bot.configuration, reviewRules: rules }
      })

      const detail = runDetailSchema.parse((await call('GET', `/bots/${bot.id}/runs/${runId}`)).body)
      const none = runDetailSchema.parse((await call('GET', `/bots/${noEnd.id}/runs/${waitsOn}`)).body)

      expect(detail.run.review).toMatchObject({
        waitHours: 2,
        atEnd: 'drop',
        freeItems: true,
        itemsFreed: false,
        byWait: false
      })
      expect(Date.parse(detail.run.review?.expiresAt ?? '') - Date.now()).toBeLessThan(2 * HOUR + 60_000)
      expect(none.run.review).toMatchObject({ waitHours: 3, state: 'waiting' })
      expect(none.run.review?.expiresAt).toBeUndefined()
    })

    it('lets the user publish a post with no expiry long after the bot’s waiting time, and discard one with the items freed', async () => {
      const noEnd = await botOf({ waitHours: 1, noExpiry: true, atEnd: 'drop', freeItems: false })
      const freeing = await botOf({ waitHours: 1, noExpiry: false, atEnd: 'drop', freeItems: true })
      const first = await waitingRun(noEnd)
      const second = await waitingRun(freeing)
      await database.item.create({
        data: {
          id: '00000000-0000-4000-8000-0000000000f1',
          botId: freeing.id,
          runId: second,
          title: 't',
          link: 'https://example.com/x',
          normalizedLink: 'https://example.com/x',
          source: 's',
          summary: 's',
          publishedAt: now,
          foundBy: [],
          topicId: 't',
          importance: 1,
          createdAt: now
        }
      })
      await database.runReview.update({
        where: { runId: first },
        data: { createdAt: new Date(now.getTime() - 400 * 24 * HOUR) }
      })

      const published = await call('POST', `/bots/${noEnd.id}/runs/${first}/review/publish`, { edits: [] })
      const discarded = await call('POST', `/bots/${freeing.id}/runs/${second}/review/discard`)

      expect(published.status).toBe(200)
      expect(discarded.status).toBe(200)
      expect(runSchema.parse(discarded.body).review).toMatchObject({ state: 'discarded', itemsFreed: true })
      expect(await database.item.count({ where: { runId: second, freedAt: { not: null } } })).toBe(1)
    })
  })
})
