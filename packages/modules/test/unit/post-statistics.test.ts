import { NotFoundException } from '@nestjs/common'
import { dayStartOf } from '../../src/bots/index.js'
import { PostStatistics, type StatisticsStore } from '../../src/publishing/application/post-statistics.js'
import { BotStatisticsController } from '../../src/publishing/interfaces/bot-statistics.controller.js'

const now = new Date('2026-12-19T10:00:00Z')
const BOT = '00000000-0000-4000-8000-0000000000b1'
const counts = { found: 3, taken: 2, published: 1, rejected: 0, deleted: 0 }

function setUp(): { statistics: PostStatistics; asked: unknown[] } {
  const asked: unknown[] = []
  const store: StatisticsStore = {
    countsSince: (since, botId) => {
      asked.push(['counts', since, botId])
      return Promise.resolve(counts)
    },
    // The longest period has a channel that nothing reached today
    channelsSince: (since) =>
      Promise.resolve(
        since.getTime() < now.getTime() - 20 * 86_400_000 ? [{ chat: '@old', published: 2, deleted: 1 }] : []
      )
  }
  return { statistics: new PostStatistics(store, { now: () => now }), asked }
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

describe('the statistics of the posts', () => {
  it('counts each period, and each channel of the longest one in all three', async () => {
    const statistics = await setUp().statistics.of(null)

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

  it('asks for one bot when it is named, from the start of each period', async () => {
    const { statistics, asked } = setUp()

    await statistics.of(BOT)

    expect(asked).toEqual([0, 6, 29].map((daysAgo) => ['counts', dayStartOf(now, 'Europe/Kyiv', daysAgo), BOT]))
  })
})

describe('the statistics of a bot for its user', () => {
  const user = {
    id: 'ann',
    email: 'ann@example.com',
    name: null,
    avatarKey: null,
    language: 'en',
    timeZone: 'UTC',
    access: 'active' as const,
    googleOff: false,
    onboardingDone: false,
    tourDone: false,
    eraseAt: null,
    createdAt: new Date(0)
  }

  it('reads a bot of the user', async () => {
    const { statistics, asked } = setUp()
    const names: [string, string][] = []
    const bots = {
      nameOf: (userId: string, botId: string) => {
        names.push([userId, botId])
        return Promise.resolve('News')
      }
    }
    const controller = new BotStatisticsController(statistics, bots as never)

    expect((await controller.get(user, BOT)).periods.today).toEqual(counts)
    expect(names).toEqual([['ann', BOT]])
    expect(asked).toHaveLength(3)
  })

  it('answers 404 for a bot that is not theirs, and counts nothing', async () => {
    const { statistics, asked } = setUp()
    const controller = new BotStatisticsController(statistics, { nameOf: () => Promise.resolve(undefined) } as never)

    await expect(controller.get(user, BOT)).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.get(user, 'not-an-id')).rejects.toBeInstanceOf(NotFoundException)
    expect(asked).toEqual([])
  })
})
