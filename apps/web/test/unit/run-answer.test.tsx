import type { RunDetail } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import { RunProblemsCard } from '../../src/components/bots/runs/run-problems'
import { runDetailOf, type RunAnswer } from '../../src/lib/bots/run-answer'
import { renderIn } from './render'

const AT = '2026-12-01T10:00:00.000Z'
const stage = { state: 'done' as const, startedAt: AT, finishedAt: AT }
const run = {
  id: '00000000-0000-4000-8000-000000000001',
  botId: '00000000-0000-4000-8000-0000000000b1',
  trigger: 'manual',
  state: 'done',
  botVersion: 1,
  stages: { search: stage, writing: stage, publishing: stage },
  createdAt: AT,
  updatedAt: AT
} as unknown as RunDetail['run']

/** The object with one key taken away, as an older API's answer lacks it. */
function without<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
  return Object.fromEntries(Object.entries(value).filter(([name]) => !keys.some((key) => key === name))) as Omit<T, K>
}

const PROBLEM_LISTS = [
  'failedSources',
  'searchesLeftOut',
  'leftOutItems',
  'footerFallbacks',
  'channelsLeftOut'
] as const

/** What an API that sends none of the lists of a release's widening answers (I-248). */
const full: RunDetail = {
  run,
  topics: [
    {
      topicId: 'energy',
      name: 'Energy',
      found: 1,
      sameLinks: 0,
      outOfScope: 0,
      excluded: 0,
      unjudged: 0,
      kept: 1,
      sameEvents: 0,
      taken: 1,
      byGroup: [{ group: 'war', count: 1 }],
      bySource: [{ source: 'rss', count: 1 }]
    }
  ],
  kept: [],
  posts: [
    {
      destinationId: 'main',
      channel: '@news',
      state: 'delivered',
      messages: [{ kind: 'text', body: 'Hi', sent: true, unknown: false }]
    }
  ],
  problems: {
    failedSources: [{ source: 'rss', reason: 'down' }],
    searchesLeftOut: [{ source: 'tavily', count: 2, reason: 'timeout' }],
    leftOutItems: [{ item: 'Weather', reason: 'too long' }],
    footerFallbacks: [{ channel: '@news', reason: 'empty' }],
    channelsLeftOut: [{ channel: '@test', mode: 'test' }]
  }
}

describe('the answer of a run read from an older API (I-248)', () => {
  it('comes out equal when it holds every list', () => {
    expect(runDetailOf(full)).toEqual(full)
  })

  it.each(PROBLEM_LISTS)('reads the missing list %s of the problems as empty, and keeps the others', (list) => {
    const rest = without(full.problems, list)
    const read = runDetailOf({ ...full, problems: rest })

    expect(read.problems[list]).toEqual([])
    for (const other of PROBLEM_LISTS.filter((name) => name !== list)) {
      expect(read.problems[other]).toEqual(full.problems[other])
    }
  })

  it('reads every missing list of the answer as empty, even the problems whole', () => {
    const topic = full.topics[0] as RunDetail['topics'][number]
    const post = full.posts[0] as RunDetail['posts'][number]
    const bareTopic = without(topic, 'byGroup', 'bySource')
    const barePost = without(post, 'messages')
    const answer: RunAnswer = { run, topics: [bareTopic], posts: [barePost] }
    const read = runDetailOf(answer as RunAnswer & Pick<RunDetail, 'run'>)

    expect(read.topics[0]).toMatchObject({ byGroup: [], bySource: [], found: 1 })
    expect(read.posts[0]).toMatchObject({ messages: [], channel: '@news' })
    expect(read.kept).toEqual([])
    expect(read.problems).toEqual({
      failedSources: [],
      searchesLeftOut: [],
      leftOutItems: [],
      footerFallbacks: [],
      channelsLeftOut: []
    })
    expect(runDetailOf({ run }).topics).toEqual([])
  })

  it('leaves the optional fields as they are', () => {
    const read = runDetailOf({
      ...full,
      problems: { ...full.problems, readers: { total: 3, reached: 2 }, webLeftOut: true }
    })

    expect(read.problems).toMatchObject({ readers: { total: 3, reached: 2 }, webLeftOut: true })
  })
})

describe('the card of what a run went without, for an answer with a list missing', () => {
  it.each(PROBLEM_LISTS)('opens without %s and shows the lines of the lists that are there', (list) => {
    const rest = without(full.problems, list)
    renderIn('en', <RunProblemsCard problems={runDetailOf({ ...full, problems: rest }).problems} />)

    expect(screen.getByRole('list').querySelectorAll('li')).toHaveLength(PROBLEM_LISTS.length - 1)
  })

  it('shows nothing for an answer that has none of the lists', () => {
    const { container } = renderIn('en', <RunProblemsCard problems={runDetailOf({ run }).problems} />)

    expect(container).toBeEmptyDOMElement()
  })
})
