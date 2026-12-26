import { MAX_TAGS_OF_A_BOT } from '@quaerentor/contracts'
import { MOST_SUGGESTIONS, suggestionsFor, TAG_PROBLEM, withTag } from '../../src/lib/bots/library/tags-draft'

describe('the tags that a bot’s settings hold', () => {
  it('adds a tag trimmed, in the case it was typed, after the others', () => {
    expect(withTag(['news'], '  Sport  ')).toEqual({ tags: ['news', 'Sport'] })
  })

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['an address', 'https://t.me/mychannel'],
    ['a mark', '#news'],
    ['too long', 'x'.repeat(25)]
  ])('refuses a tag that is %s', (_why, typed) => {
    expect(withTag([], typed)).toEqual({ problem: TAG_PROBLEM.Invalid })
  })

  it('refuses the same tag in another case, and more tags than a bot may have', () => {
    expect(withTag(['News'], 'news')).toEqual({ problem: TAG_PROBLEM.Repeated })
    const full = Array.from({ length: MAX_TAGS_OF_A_BOT }, (_unused, index) => `tag ${String(index)}`)
    expect(withTag(full, 'one more')).toEqual({ problem: TAG_PROBLEM.TooMany })
  })
})

describe('the suggested tags', () => {
  it('leave out those the bot has, in any case, and keep only those that hold what is typed', () => {
    const suggested = ['news', 'sport', 'ukraine', 'newsletter']

    expect(suggestionsFor(suggested, ['Sport'], '')).toEqual(['news', 'ukraine', 'newsletter'])
    expect(suggestionsFor(suggested, [], 'NEWS')).toEqual(['news', 'newsletter'])
    expect(suggestionsFor(suggested, [], 'zzz')).toEqual([])
  })

  it('are at most as many as the page shows', () => {
    const many = Array.from({ length: 40 }, (_unused, index) => `tag${String(index)}`)

    expect(suggestionsFor(many, [], '')).toHaveLength(MOST_SUGGESTIONS)
  })
})
