import { dayStartOf } from '../../src/bots/index.js'
import { ADMIN_POSTS, ADMIN_POSTS_PAGE_SIZE, AdminPosts } from '../../src/admin-bots/application/admin-posts.js'
import type { AdminPostRecord, AdminPostStore } from '../../src/admin-bots/application/admin-post-store.js'
import { AdminPostsController } from '../../src/admin-bots/interfaces/admin-posts.controller.js'
import { AdminBotsModule } from '../../src/admin-bots/admin-bots.module.js'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import { NotFoundException } from '@nestjs/common'
import type { User } from '../../src/accounts/index.js'

const BOT = '00000000-0000-4000-8000-0000000000b1'
const RUN = '00000000-0000-4000-8000-0000000000a1'
/** The admin who asks: only its id is read. */
const ADMIN = { id: '00000000-0000-4000-8000-0000000000ad' } as User
const now = new Date('2026-12-19T10:00:00Z')
const counts = { found: 3, taken: 2, published: 1, rejected: 0, deleted: 0 }
const post = (index: number): AdminPostRecord => ({
  runId: `run-${String(index)}`,
  botId: BOT,
  botName: 'News',
  ownerEmail: 'ann@example.com',
  at: now,
  destinations: []
})

interface Given {
  readonly posts?: AdminPostRecord[]
  readonly owner?: string | null
  readonly found?: boolean
}

function setUp({ posts = [], owner = 'ann', found = true }: Given = {}): {
  service: AdminPosts
  asked: unknown[]
} {
  const asked: unknown[] = []
  const store: AdminPostStore = {
    page: (search, after, size) => {
      asked.push({ search, after })
      return Promise.resolve(posts.slice(0, size))
    },
    countsSince: () => Promise.resolve(counts),
    // The longest period has a channel that nothing reached today
    channelsSince: (since) =>
      Promise.resolve(
        since.getTime() < now.getTime() - 20 * 86_400_000 ? [{ chat: '@old', published: 2, deleted: 1 }] : []
      ),
    ownerOf: () => Promise.resolve(owner)
  }
  const publications = {
    takeDown: (...args: unknown[]) => {
      asked.push(['takeDown', ...args])
      return Promise.resolve(found)
    },
    resend: (...args: unknown[]) => {
      asked.push(['resend', ...args])
      return Promise.resolve(found)
    }
  }
  return { service: new AdminPosts(store, publications, { now: () => now }), asked }
}

describe('the periods of the statistics', () => {
  it('begin at midnight of the time zone: today, and the days before', () => {
    expect([0, 6, 29].map((daysAgo) => dayStartOf(now, 'Europe/Kyiv', daysAgo))).toEqual([
      new Date('2026-12-18T22:00:00Z'),
      new Date('2026-12-12T22:00:00Z'),
      new Date('2026-11-19T22:00:00Z')
    ])
    // Summer time: the offset of the day itself
    expect(dayStartOf(new Date('2026-04-01T12:00:00Z'), 'Europe/Kyiv', 6)).toEqual(new Date('2026-03-25T22:00:00Z'))
  })
})

describe('the posts of every bot', () => {
  it('pages the list with its cursor, and passes the search and the place after it', async () => {
    const { service, asked } = setUp({
      posts: Array.from({ length: ADMIN_POSTS_PAGE_SIZE + 1 }, (_none, index) => post(index))
    })

    const list = await service.search({ search: 'news', after: { at: now.toISOString(), runId: RUN } })

    expect(list.posts).toHaveLength(ADMIN_POSTS_PAGE_SIZE)
    expect(list.next).toEqual({ at: now.toISOString(), runId: `run-${String(ADMIN_POSTS_PAGE_SIZE - 1)}` })
    expect(asked).toEqual([{ search: 'news', after: { at: now, runId: RUN } }])
    expect((await setUp({ posts: [post(1)] }).service.search({})).next).toBeNull()
  })

  it('counts each period, and each channel of the longest one in all three', async () => {
    const statistics = await setUp().service.statistics()

    expect(statistics.periods).toEqual({ today: counts, last7Days: counts, last30Days: counts })
    expect(statistics.channels).toEqual([
      {
        chat: '@old',
        today: { published: 0, deleted: 0 },
        last7Days: { published: 0, deleted: 0 },
        last30Days: { published: 2, deleted: 1 }
      }
    ])
  })

  it('asks the take-down and the resend in the owner’s name, tells the answer to the admin, and answers 404 for no such bot or run', async () => {
    const { service, asked } = setUp()
    const controller = new AdminPostsController(service)

    expect(await controller.takeDown(ADMIN, BOT, RUN)).toEqual({ queued: true })
    expect(await controller.resend(ADMIN, BOT, RUN)).toEqual({ queued: true })
    expect(asked).toEqual([
      ['takeDown', { id: 'ann', language: 'en', timeZone: 'UTC' }, BOT, RUN, ADMIN.id],
      ['resend', { id: 'ann', language: 'en', timeZone: 'UTC' }, BOT, RUN, ADMIN.id]
    ])
    for (const none of [setUp({ owner: null }), setUp({ found: false })]) {
      const refused = new AdminPostsController(none.service)
      await expect(refused.takeDown(ADMIN, BOT, RUN)).rejects.toBeInstanceOf(NotFoundException)
      await expect(refused.resend(ADMIN, BOT, RUN)).rejects.toBeInstanceOf(NotFoundException)
    }
    expect(() => controller.takeDown(ADMIN, BOT, 'x')).toThrow(NotFoundException)
  })

  it('is made over the store by the provider of the module', () => {
    const providers = Reflect.getMetadata('providers', AdminBotsModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const provider = providers.find((each) => each.provide === ADMIN_POSTS)

    expect(provider?.useFactory?.({}, {}, {})).toBeInstanceOf(AdminPosts)
  })

  it('lists and counts through its controller', async () => {
    const controller = new AdminPostsController(setUp({ posts: [post(1)] }).service)

    expect((await controller.search({})).posts).toHaveLength(1)
    expect((await controller.statistics()).periods.today).toEqual(counts)
  })

  it('tells the audit log of a take-down and a resend: the run and its bot', () => {
    const handlers = AdminPostsController.prototype as unknown as Record<'takeDown' | 'resend', object>
    for (const [handler, action] of [
      ['takeDown', 'post.take_down'],
      ['resend', 'post.resend']
    ] as const) {
      const audit = auditedOf(handlers[handler])
      expect(audit?.action).toBe(action)
      expect(audit?.of({ params: { botId: BOT, runId: RUN }, body: undefined, answer: undefined, note: {} })).toEqual({
        type: 'run',
        id: RUN,
        change: { botId: BOT }
      })
      expect(audit?.of({ params: {}, body: undefined, answer: undefined, note: {} })).toMatchObject({ id: null })
    }
  })
})
