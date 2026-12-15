import { jest } from '@jest/globals'
import { DeduplicateEvents } from '../../../../../src/writing/application/deduplication/deduplicate-events.js'
import { LanguageModelFailed } from '../../../../../src/writing/application/language-model-failed.js'
import type { LanguageModel } from '../../../../../src/writing/application/language-model.js'
import { EVENT_INSTRUCTION } from '../../../../../src/writing/application/prompts.js'
import type { NewsItem } from '../../../../../src/writing/domain/news-item.js'
import { createTimeWindow } from '@quaerentor/kernel'
import { aNewsItem } from '../../../../support/writing/builders/news-item.js'
import { aSelected } from '../../../../support/writing/builders/selected-candidate.js'
import { FakeLanguageModel } from '../../../../support/writing/fakes/fake-language-model.js'

const window = createTimeWindow(new Date('2026-12-01T05:00:00Z'), new Date('2026-12-01T14:00:00Z'))
const log = { warn: jest.fn() }

/** A store whose recent items are `stored`, recording since when it was read. */
function storeOf(stored: readonly NewsItem[]): {
  publishedSince: (since: Date) => Promise<readonly NewsItem[]>
  since: Date[]
} {
  const since: Date[] = []
  return {
    since,
    publishedSince: (from) => {
      since.push(from)
      return Promise.resolve(stored.filter((item) => item.publishedAt.getTime() >= from.getTime()))
    }
  }
}

describe('DeduplicateEvents', () => {
  const nbu = aSelected('nbu', 4, { publishedAt: new Date('2026-12-01T10:00:00Z') })
  const nbuAgain = aSelected('nbu-again', 5, { publishedAt: new Date('2026-12-01T11:00:00Z') })
  const metro = aSelected('metro', 3)
  const aid = aSelected('aid', 4)

  beforeEach(() => {
    log.warn.mockClear()
  })

  it('takes one story of each event, the most important, in the order of the candidates', async () => {
    const model = new FakeLanguageModel().reply({
      answer: {
        events: [
          { refs: ['n3'], storedRef: null },
          { refs: ['n1', 'n2'], storedRef: null }
        ]
      }
    })

    const stories = await new DeduplicateEvents(model, storeOf([]), log).deduplicate([nbu, nbuAgain, metro], window)

    expect(stories).toEqual([nbuAgain, metro])
  })

  it('takes nothing of an event already stored, and compares with the items stored 72 hours before the window up to its end', async () => {
    const recent = aNewsItem({
      id: 'stored-aid',
      title: 'Пакет допомоги',
      publishedAt: new Date('2026-11-30T20:00:00Z')
    })
    const tooOld = aNewsItem({ id: 'stored-old', publishedAt: new Date('2026-11-28T04:59:59Z') })
    const after = aNewsItem({ id: 'stored-after', publishedAt: new Date('2026-12-01T14:00:00Z') })
    const store = storeOf([tooOld, recent, after])
    const model = new FakeLanguageModel().reply({
      answer: {
        events: [
          { refs: ['n1'], storedRef: 's1' },
          { refs: ['n2'], storedRef: null }
        ]
      }
    })

    const stories = await new DeduplicateEvents(model, store, log).deduplicate([aid, metro], window)

    expect(stories).toEqual([metro])
    expect(store.since).toEqual([new Date('2026-11-28T05:00:00Z')])
    const [request] = model.requests
    expect(request?.instruction).toBe(EVENT_INSTRUCTION)
    const input = JSON.parse(request?.input ?? '') as { newItems: unknown[]; storedItems: unknown[] }
    expect(input.storedItems).toEqual([{ ref: 's1', title: recent.title, summary: recent.summary }])
    expect(input.newItems[0]).toEqual({ ref: 'n1', title: aid.candidate.title, summary: aid.candidate.summary })
  })

  it('sends the first 200 characters of a summary, and no link', async () => {
    const long = aSelected('long', 3, { summary: 'а'.repeat(300) })
    const stored = aNewsItem({
      id: 'stored-long',
      summary: 'б'.repeat(300),
      publishedAt: new Date('2026-12-01T01:00:00Z')
    })
    const model = new FakeLanguageModel().reply({ answer: { events: [{ refs: ['n1'], storedRef: null }] } })

    await new DeduplicateEvents(model, storeOf([stored]), log).deduplicate([long], window)

    const input = model.requests[0]?.input ?? ''
    expect(input).toContain(`"${'а'.repeat(200)}"`)
    expect(input).toContain(`"${'б'.repeat(200)}"`)
    expect(input).not.toContain('https://')
  })

  it('asks nothing and reads nothing when no candidate was kept', async () => {
    const model = new FakeLanguageModel()
    const store = storeOf([])

    await expect(new DeduplicateEvents(model, store, log).deduplicate([], window)).resolves.toEqual([])
    expect(model.requests).toHaveLength(0)
    expect(store.since).toHaveLength(0)
  })

  it('fails with LanguageModelFailed when the model gives no usable answer', async () => {
    const failure = new LanguageModelFailed('2 answers in a row were not usable')
    const model = new FakeLanguageModel().reply({ failure })

    await expect(new DeduplicateEvents(model, storeOf([]), log).deduplicate([nbu], window)).rejects.toBe(failure)
  })

  it('does not trust an answer that the schema of the request did not parse', async () => {
    const careless: LanguageModel = { generateStructured: <Answer>() => Promise.resolve({ events: [] } as Answer) }

    await expect(new DeduplicateEvents(careless, storeOf([]), log).deduplicate([nbu], window)).rejects.toThrow(
      'the answer of the events is refused: 1 of 1 new items are in no event'
    )
  })

  it('takes the stories of an answer with mistakes and warns of what it corrected (I-29)', async () => {
    const others = [1, 2, 3, 4, 5].map((number) => aSelected(`other-${String(number)}`, 3))
    const model = new FakeLanguageModel().reply({
      answer: {
        events: [
          { refs: ['n1', 'n9'], storedRef: 's7' },
          ...[3, 4, 5].map((n) => ({ refs: [`n${String(n)}`], storedRef: null }))
        ]
      }
    })

    const stories = await new DeduplicateEvents(model, storeOf([]), log).deduplicate(others, window)

    expect(stories).toEqual(others)
    expect(model.requests[0]?.secondModelOnRefusal).toBe(true)
    expect(log.warn).toHaveBeenCalledWith(
      {
        newItems: 5,
        storedItems: 0,
        counts: { unknownStoredRef: 1, unknownRef: 1, unplaced: 1 },
        first: ['unknownStoredRef s7', 'unknownRef n9', 'unplaced n2']
      },
      'the answer of the events was corrected'
    )
  })
})
