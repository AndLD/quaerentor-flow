import { LIBRARY_TASK, libraryQueue, libraryTagsSchema } from '../../src/index.js'

describe("the library's queue and tags", () => {
  it('takes the check of the feeds and the tags of an entry, and refuses any other job', () => {
    const entryId = '00000000-0000-4000-8000-0000000000e1'
    const userId = '00000000-0000-4000-8000-00000000000a'
    expect(libraryQueue.parse({ task: LIBRARY_TASK.CheckFeeds })).toEqual({ task: 'check-feeds' })
    expect(libraryQueue.parse({ task: LIBRARY_TASK.ProposeTags, entryId, userId })).toEqual({
      task: 'propose-tags',
      entryId,
      userId
    })
    expect(() => libraryQueue.parse({ task: 'propose-tags', entryId: 'x', userId })).toThrow()
    expect(() => libraryQueue.parse({ task: 'retention' })).toThrow()
  })

  it('takes at most five topics and a country, a language and a kind of content or none', () => {
    const tags = { topics: ['economy'], country: 'Ukraine', language: null, content: 'news' }
    expect(libraryTagsSchema.parse(tags)).toEqual(tags)
    expect(libraryTagsSchema.safeParse({ ...tags, topics: ['a', 'b', 'c', 'd', 'e', 'f'] }).success).toBe(false)
  })
})
