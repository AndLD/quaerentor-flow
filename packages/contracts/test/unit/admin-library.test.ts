import {
  adminLibrarySearchSchema,
  editLibraryEntrySchema,
  LIBRARY_STATE_FILTER,
  LONGEST_ENTRY_NAME,
  reviewLibraryEntrySchema
} from '../../src/index.js'

// The review of the library in the admin area (task 13.13): what the routes take.

describe('the review of the library, as the routes take it', () => {
  it('takes a search by a part of an address, a kind, a state and the page after an entry, and trims the search', () => {
    expect(
      adminLibrarySearchSchema.parse({
        search: ' news ',
        kind: 'feed',
        state: LIBRARY_STATE_FILTER.Dead,
        after: '00000000-0000-4000-8000-000000000001'
      })
    ).toMatchObject({ search: 'news', kind: 'feed', state: 'dead' })
    expect(adminLibrarySearchSchema.safeParse({}).success).toBe(true)
  })

  it('refuses a kind or a state that is not one, a page that is not an id, and what is not asked', () => {
    expect(adminLibrarySearchSchema.safeParse({ kind: 'private' }).success).toBe(false)
    expect(adminLibrarySearchSchema.safeParse({ state: 'private' }).success).toBe(false)
    expect(adminLibrarySearchSchema.safeParse({ after: 'news.example' }).success).toBe(false)
    expect(adminLibrarySearchSchema.safeParse({ extra: 1 }).success).toBe(false)
  })

  it('takes a decision that is a yes or a no and nothing else', () => {
    expect(reviewLibraryEntrySchema.parse({ approved: false })).toEqual({ approved: false })
    expect(reviewLibraryEntrySchema.safeParse({}).success).toBe(false)
    expect(reviewLibraryEntrySchema.safeParse({ approved: 'yes' }).success).toBe(false)
  })

  it('takes an edit of any of the name, the address and the tags, and none that changes nothing', () => {
    const tags = { topics: ['energy'], country: 'Ukraine', language: null, content: null }
    expect(editLibraryEntrySchema.parse({ name: ' The news ', tags })).toEqual({ name: 'The news', tags })
    expect(editLibraryEntrySchema.parse({ address: 'https://a.example/rss' })).toEqual({
      address: 'https://a.example/rss'
    })
    expect(editLibraryEntrySchema.safeParse({}).success).toBe(false)
  })

  it('refuses an empty or a long name, tags with more than five topics, and a field it does not know', () => {
    expect(editLibraryEntrySchema.safeParse({ name: '  ' }).success).toBe(false)
    expect(editLibraryEntrySchema.safeParse({ name: 'x'.repeat(LONGEST_ENTRY_NAME + 1) }).success).toBe(false)
    const topics = ['a', 'b', 'c', 'd', 'e', 'f']
    expect(
      editLibraryEntrySchema.safeParse({ tags: { topics, country: null, language: null, content: null } }).success
    ).toBe(false)
    expect(editLibraryEntrySchema.safeParse({ name: 'x', visibility: 'approved' }).success).toBe(false)
  })
})
