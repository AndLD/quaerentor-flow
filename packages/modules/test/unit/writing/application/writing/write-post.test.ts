import { LANGUAGE_PACKS } from '../../../../../src/writing/domain/language-pack.js'
import { LanguageModelFailed } from '../../../../../src/writing/application/language-model-failed.js'
import { WritePost } from '../../../../../src/writing/application/writing/write-post.js'
import { composeDigest, type Digest } from '../../../../../src/writing/domain/digest.js'
import type { PostTemplate } from '../../../../../src/writing/domain/post-template.js'
import { NO_WRITING } from '../../../../../src/writing/domain/post-writing.js'
import type { Topic } from '../../../../../src/writing/domain/topic.js'
import { anItem } from '../../../../support/writing/builders/item.js'
import { FakeLanguageModel } from '../../../../support/writing/fakes/fake-language-model.js'

const silent = { info: () => undefined, warn: () => undefined }

const topics: Topic[] = [
  { id: 'economy', name: 'Економіка', parts: [] },
  { id: 'local', name: 'Локальні', parts: [{ id: 'cities', name: 'Міста' }] }
]
const noSummary: PostTemplate = {
  header: { text: 'Новини', style: 'bold' },
  topic: { text: '{name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'underline' },
  item: { text: '{emoji} {title} · {source}', style: 'plain', emoji: '▪️' }
}

const template: PostTemplate = { ...noSummary, summary: { text: 'Коротко:', style: 'bold' } }

function digest(): Digest {
  const composed = composeDigest(
    [
      anItem({ id: 'rate', title: 'Долар — 45,21 грн', importance: 5, placement: { topicId: 'economy' } }),
      anItem({
        id: 'metro',
        title: 'Метро до 23:00',
        importance: 4,
        placement: { topicId: 'local', partId: 'cities' }
      })
    ],
    topics,
    30
  )
  if (composed === undefined) {
    throw new Error('the fixture makes a digest')
  }
  return composed
}

describe('WritePost', () => {
  it('asks the model once with the titles and topics of the listed items, and reads its answer by reference', async () => {
    const model = new FakeLanguageModel().reply({
      answer: {
        items: [
          { ref: 'i1', emoji: '💵', numbers: ['45,21'], dates: [] },
          { ref: 'i2', emoji: '🚇', numbers: [], dates: ['до 23:00'] }
        ],
        summary: { text: 'Долар — 45,21 грн', numbers: [], dates: [] }
      }
    })

    const writing = await new WritePost(model, silent, LANGUAGE_PACKS.uk).write(digest(), template)

    expect(model.requests).toHaveLength(1)
    expect(JSON.parse(model.requests[0]?.input ?? '')).toEqual({
      items: [
        { ref: 'i1', topic: 'Економіка', title: 'Долар — 45,21 грн' },
        { ref: 'i2', topic: 'Локальні', title: 'Метро до 23:00' }
      ]
    })
    expect(model.requests[0]?.instruction).toContain('only from the titles')
    expect(writing.items.get('metro')).toEqual({ emoji: '🚇', highlights: [{ kind: 'date', text: 'до 23:00' }] })
    expect(writing.summary?.text).toBe('Долар — 45,21 грн')
  })

  it('leaves the summary out of a template without its label', async () => {
    const model = new FakeLanguageModel().reply(
      { answer: { items: [], summary: { text: 'Підсумок', numbers: [], dates: [] } } },
      { answer: { items: [], summary: null } }
    )

    expect(await new WritePost(model, silent, LANGUAGE_PACKS.uk).write(digest(), noSummary)).toEqual({
      items: new Map()
    })
    expect(JSON.parse(model.requests[0]?.input ?? '')).toMatchObject({ summaryWanted: false })
  })

  it('asks nothing when the template shows nothing the model writes, or the post lists no item', async () => {
    const model = new FakeLanguageModel()
    const plain = { ...noSummary, item: { text: '{source}', style: 'plain' as const } }

    expect(await new WritePost(model, silent, LANGUAGE_PACKS.uk).write(digest(), plain)).toBe(NO_WRITING)
    expect(
      await new WritePost(model, silent, LANGUAGE_PACKS.uk).write({ sections: [], listed: [], skipped: [] }, template)
    ).toBe(NO_WRITING)
    expect(model.requests).toEqual([])
  })

  it('fails with LanguageModelFailed when the model gives no usable answer', async () => {
    const model = new FakeLanguageModel().reply({ answer: { items: [{ ref: 'i9' }], summary: null } })

    await expect(new WritePost(model, silent, LANGUAGE_PACKS.uk).write(digest(), template)).rejects.toBeInstanceOf(
      LanguageModelFailed
    )
  })
})

/** A digest of `count` items of the economy, their ids `n1`, `n2`, …, in the order the post shows them. */
function longDigest(count: number): Digest {
  const composed = composeDigest(
    Array.from({ length: count }, (_none, index) =>
      anItem({
        id: `n${String(index + 1)}`,
        title: `Новина ${String(index + 1)}`,
        importance: count - index,
        placement: { topicId: 'economy' }
      })
    ),
    topics,
    count
  )
  if (composed === undefined) {
    throw new Error('the fixture makes a digest')
  }
  return composed
}

const refs = (from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_none, index) => `i${String(from + index)}`)

const answered = (list: readonly string[], summary: string | null = null, emoji = '💵'): { answer: object } => ({
  answer: {
    items: list.map((ref) => ({ ref, emoji, numbers: [], dates: [] })),
    summary: summary === null ? null : { text: summary, numbers: [], dates: [] }
  }
})

interface Input {
  readonly items: readonly { readonly ref: string }[]
  readonly otherItems?: readonly unknown[]
  readonly summaryWanted?: boolean
}

const inputs = (model: FakeLanguageModel): Input[] =>
  model.requests.map((request) => JSON.parse(request.input) as Input)

describe('WritePost of a long post (I-17)', () => {
  const logged: [string, object, string][] = []
  const log = {
    info: (fields: object, message: string) => void logged.push(['info', fields, message]),
    warn: (fields: object, message: string) => void logged.push(['warn', fields, message])
  }
  const none = { leftOut: 0, noEmoji: 0, notOneEmoji: 0, requestFailed: 0 }
  beforeEach(() => {
    logged.length = 0
  })

  it('writes 58 items in two requests, the summary with the first one from all the titles', async () => {
    const model = new FakeLanguageModel().reply(answered(refs(1, 30), 'Підсумок'), answered(refs(31, 58)))

    const writing = await new WritePost(model, log, LANGUAGE_PACKS.uk).write(longDigest(58), template)

    const [first, second] = inputs(model)
    expect(model.requests).toHaveLength(2)
    expect(first?.items.map((item) => item.ref)).toEqual(refs(1, 30))
    expect(first?.otherItems).toHaveLength(28)
    expect(first?.summaryWanted).toBeUndefined()
    expect(second?.items.map((item) => item.ref)).toEqual(refs(31, 58))
    expect(second).toMatchObject({ summaryWanted: false })
    expect(second?.otherItems).toBeUndefined()
    expect([...writing.items.values()].filter((item) => item.emoji === '💵')).toHaveLength(58)
    expect(writing.summary?.text).toBe('Підсумок')
    expect(logged).toEqual([
      [
        'info',
        { runId: 'run-1', items: 58, withEmoji: 58, askedAgain: 0, missingAtFirst: none, missing: none },
        'the emoji of a post were written'
      ]
    ])
  })

  it('writes a post of 300 items, the most a bot lists, in ten requests (I-119)', async () => {
    const parts = Array.from({ length: 10 }, (_none, index) => refs(index * 30 + 1, index * 30 + 30))
    const model = new FakeLanguageModel().reply(
      ...parts.map((part, index) => answered(part, index ? null : 'Підсумок'))
    )

    const writing = await new WritePost(model, log, LANGUAGE_PACKS.uk).write(longDigest(300), template)

    expect(inputs(model).map(({ items }) => items.length)).toEqual(Array<number>(10).fill(30))
    expect(inputs(model)[0]?.otherItems).toHaveLength(270)
    expect(writing.items.size).toBe(300)
  })

  it('asks once more for the items left out or without a valid emoji, and leaves only those still without one', async () => {
    const model = new FakeLanguageModel().reply(
      {
        answer: {
          items: [
            { ref: 'i1', emoji: '💵', numbers: [], dates: [] },
            { ref: 'i2', emoji: null, numbers: [], dates: [] },
            { ref: 'i3', emoji: 'ok', numbers: [], dates: [] }
          ],
          summary: null
        }
      },
      answered(['i2', 'i4'], null, '🚆')
    )

    const writing = await new WritePost(model, log, LANGUAGE_PACKS.uk).write(longDigest(4), template)

    expect(inputs(model)[1]?.items.map((item) => item.ref)).toEqual(['i2', 'i3', 'i4'])
    expect(['n1', 'n2', 'n3', 'n4'].map((id) => writing.items.get(id)?.emoji)).toEqual(['💵', '🚆', undefined, '🚆'])
    expect(model.requests).toHaveLength(2)
    expect(logged[0]?.[1]).toMatchObject({
      withEmoji: 3,
      askedAgain: 3,
      missingAtFirst: { ...none, leftOut: 1, noEmoji: 1, notOneEmoji: 1 },
      missing: { ...none, leftOut: 1 }
    })
  })

  it('keeps what the other requests wrote when a later one fails, and asks for its items again', async () => {
    const failure = { failure: new LanguageModelFailed('overloaded') }
    const model = new FakeLanguageModel().reply(answered(refs(1, 30)), failure, failure)

    const writing = await new WritePost(model, log, LANGUAGE_PACKS.uk).write(longDigest(31), template)

    expect(writing.items.size).toBe(30)
    expect(model.requests).toHaveLength(3)
    expect(logged.map(([level]) => level)).toEqual(['warn', 'warn', 'info'])
    expect(logged.at(-1)?.[1]).toMatchObject({ withEmoji: 30, missing: { ...none, requestFailed: 1 } })
  })

  it('passes on an error that is not the model’s from a later request', async () => {
    const model = new FakeLanguageModel().reply(answered(refs(1, 30)), { failure: new Error('boom') })

    await expect(new WritePost(model, log, LANGUAGE_PACKS.uk).write(longDigest(31), template)).rejects.toThrow('boom')
  })

  it('asks no second time for a template that shows no emoji, and once for one that shows the summary alone', async () => {
    const titles = { ...template, item: { text: '{title}', style: 'plain' as const } }
    const model = new FakeLanguageModel().reply(answered([]), answered([]))
    await new WritePost(model, log, LANGUAGE_PACKS.uk).write(longDigest(31), titles)
    expect(model.requests).toHaveLength(2)

    const summaryAlone = { ...template, item: { text: '{source}', style: 'plain' as const } }
    const one = new FakeLanguageModel().reply(answered([], 'Підсумок'))
    const writing = await new WritePost(one, log, LANGUAGE_PACKS.uk).write(longDigest(31), summaryAlone)
    expect(one.requests).toHaveLength(1)
    expect(writing.summary?.text).toBe('Підсумок')
    expect(logged).toEqual([])
  })
})
