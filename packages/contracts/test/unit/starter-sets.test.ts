import {
  STARTER_SET_MAX,
  starterLanguagesSchema,
  starterOrderSchema,
  starterSearchSchema,
  starterSetsSchema
} from '../../src/index.js'

const ID = '00000000-0000-4000-8000-0000000000c1'

describe('the starter sets of sources in the contract (28.9)', () => {
  it('takes the languages one source stands in, each once and each offered, and none at all', () => {
    expect(starterLanguagesSchema.safeParse({ languages: ['uk', 'de'] }).success).toBe(true)
    expect(starterLanguagesSchema.safeParse({ languages: [] }).success).toBe(true)
    expect(starterLanguagesSchema.safeParse({ languages: ['uk', 'uk'] }).success).toBe(false)
    expect(starterLanguagesSchema.safeParse({ languages: ['xx'] }).success).toBe(false)
    expect(starterLanguagesSchema.safeParse({ languages: ['uk'], more: 1 }).success).toBe(false)
  })

  it('takes an order of at most the most a set holds, of ids', () => {
    expect(starterOrderSchema.safeParse({ entries: [ID] }).success).toBe(true)
    expect(
      starterOrderSchema.safeParse({ entries: Array.from({ length: STARTER_SET_MAX + 1 }, () => ID) }).success
    ).toBe(false)
    expect(starterOrderSchema.safeParse({ entries: ['a'] }).success).toBe(false)
  })

  it('takes a search with a word of a length that the library takes, and a kind', () => {
    expect(starterSearchSchema.parse({ search: '  dw  ', kind: 'outlet' })).toEqual({ search: 'dw', kind: 'outlet' })
    expect(starterSearchSchema.safeParse({ search: 'x'.repeat(101) }).success).toBe(false)
    expect(starterSearchSchema.safeParse({ kind: 'blog' }).success).toBe(false)
  })

  it('reads the sets as the API answers them', () => {
    const entry = { id: ID, kind: 'feed', address: 'https://dw.com/rss', name: 'DW', given: false }

    expect(starterSetsSchema.safeParse({ max: 20, sets: [{ language: 'uk', entries: [entry] }] }).success).toBe(true)
    expect(starterSetsSchema.safeParse({ max: 0, sets: [] }).success).toBe(false)
  })
})
