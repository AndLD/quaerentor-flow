import { z } from 'zod'

import {
  eventAnswerSchema,
  readEventAnswer
} from '../../../../../src/writing/application/deduplication/event-answer.js'

const candidates = new Map([
  ['n1', 'first'],
  ['n2', 'second'],
  ['n3', 'third']
])
const storedRefs = new Set(['s1', 's2'])

describe('readEventAnswer', () => {
  it('reads the events, each with its new candidates and its stored item', () => {
    const answer = {
      events: [
        { refs: ['n1', 'n3'], storedRef: null },
        { refs: ['n2'], storedRef: 's2' }
      ]
    }

    expect(readEventAnswer(answer, candidates, storedRefs)).toEqual({
      events: [
        { members: ['first', 'third'], storedRef: null },
        { members: ['second'], storedRef: 's2' }
      ],
      corrections: []
    })
  })

  it('reads the text "null" for the stored item as none, as the model writes it at times', () => {
    const answer = { events: [{ refs: ['n1', 'n2', 'n3'], storedRef: 'null' }] }

    expect(readEventAnswer(answer, candidates, storedRefs)).toEqual({
      events: [{ members: ['first', 'second', 'third'], storedRef: null }],
      corrections: []
    })
    expect(eventAnswerSchema(candidates, storedRefs).safeParse(answer).success).toBe(true)
  })
})

/** Ten new items, so that two of them with no place are a fifth. */
const ten = new Map(Array.from({ length: 10 }, (_none, index) => [`n${String(index + 1)}`, index + 1]))
const rest = (...taken: number[]): string[] =>
  [...ten].filter(([, number]) => !taken.includes(number)).map(([ref]) => ref)

describe('readEventAnswer, an answer with mistakes (I-29)', () => {
  it('takes a stored item among the new ones as the stored item of its event', () => {
    const answer = {
      events: [
        { refs: ['n1', 's2'], storedRef: null },
        { refs: rest(1), storedRef: null }
      ]
    }

    const read = readEventAnswer(answer, ten, storedRefs)

    expect(read.events[0]).toEqual({ members: [1], storedRef: 's2' })
    expect(read.corrections).toEqual([{ kind: 'storedAmongNew', ref: 's2' }])
  })

  it('keeps the stored item an event already has before one among its new ones', () => {
    const answer = {
      events: [
        { refs: ['n1', 's2'], storedRef: 's1' },
        { refs: rest(1), storedRef: null }
      ]
    }

    expect(readEventAnswer(answer, ten, storedRefs).events[0]).toEqual({ members: [1], storedRef: 's1' })
  })

  it('leaves out a reference that names no item', () => {
    const answer = { events: [{ refs: [...rest(), 'n192'], storedRef: null }] }

    const read = readEventAnswer(answer, ten, storedRefs)

    expect(read.events).toEqual([{ members: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], storedRef: null }])
    expect(read.corrections).toEqual([{ kind: 'unknownRef', ref: 'n192' }])
  })

  it('leaves an item of two events in the first, and leaves out an event left with no new item', () => {
    const answer = {
      events: [
        { refs: rest(), storedRef: null },
        { refs: ['n2'], storedRef: 's1' }
      ]
    }

    const read = readEventAnswer(answer, ten, storedRefs)

    expect(read.events).toHaveLength(1)
    expect(read.corrections).toEqual([
      { kind: 'repeatedRef', ref: 'n2' },
      { kind: 'emptyEvent', ref: 'event 2' }
    ])
  })

  it('reads a stored reference that names no stored item as none', () => {
    const answer = { events: [{ refs: rest(), storedRef: 's9' }] }

    const read = readEventAnswer(answer, ten, storedRefs)

    expect(read.events[0]?.storedRef).toBeNull()
    expect(read.corrections).toEqual([{ kind: 'unknownStoredRef', ref: 's9' }])
  })

  it('makes an item in no event an event of its own', () => {
    const answer = { events: [{ refs: rest(9, 10), storedRef: 's1' }] }

    const read = readEventAnswer(answer, ten, storedRefs)

    expect(read.events.slice(1)).toEqual([
      { members: [9], storedRef: null },
      { members: [10], storedRef: null }
    ])
    expect(read.refusal).toBeUndefined()
  })

  it('corrects all the mistakes together', () => {
    const answer = {
      events: [
        { refs: ['n1', 's2', 'n226'], storedRef: null },
        { refs: ['n1', 'n2'], storedRef: 's9' },
        { refs: ['s1'], storedRef: null },
        { refs: rest(1, 2, 3), storedRef: 'null' }
      ]
    }

    const read = readEventAnswer(answer, ten, storedRefs)

    expect(read.events).toEqual([
      { members: [1], storedRef: 's2' },
      { members: [2], storedRef: null },
      { members: [4, 5, 6, 7, 8, 9, 10], storedRef: null },
      { members: [3], storedRef: null }
    ])
    expect(read.corrections.map(({ kind }) => kind)).toEqual([
      'storedAmongNew',
      'unknownRef',
      'unknownStoredRef',
      'repeatedRef',
      'storedAmongNew',
      'emptyEvent',
      'unplaced'
    ])
    expect(read.refusal).toBeUndefined()
  })

  it('refuses an answer that leaves more than a fifth of the new items in no event', () => {
    const answer = { events: [{ refs: rest(8, 9, 10), storedRef: null }] }

    expect(readEventAnswer(answer, ten, storedRefs).refusal).toBe(
      '3 of 10 new items are in no event (unplaced 3; first: unplaced n8, unplaced n9, unplaced n10)'
    )
  })
})

describe('eventAnswerSchema', () => {
  it('parses an answer with a few mistakes, and refuses one with too much missing, so the model is asked again', () => {
    const schema = eventAnswerSchema(ten, storedRefs)

    expect(schema.safeParse({ events: [{ refs: [...rest(10), 'n99'], storedRef: 's9' }] }).success).toBe(true)
    const refused = schema.safeParse({ events: [{ refs: ['n1'], storedRef: null }] })
    expect(refused.error?.issues.map((issue) => issue.message)).toEqual([
      expect.stringContaining('9 of 10 new items are in no event') as string
    ])
  })

  it('sends a JSON schema that does not grow with the candidates and the stored items (I-14)', () => {
    const refs = (prefix: string, count: number): string[] =>
      Array.from({ length: count }, (_none, index) => `${prefix}${String(index + 1)}`)
    const jsonSchema = (fresh: number, stored: number): unknown =>
      z.toJSONSchema(eventAnswerSchema(new Map(refs('n', fresh).map((ref) => [ref, ref])), new Set(refs('s', stored))))

    expect(jsonSchema(400, 500)).toEqual(jsonSchema(1, 0))
  })
})
