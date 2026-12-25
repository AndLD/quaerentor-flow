import {
  beginningOf,
  botLikeSchema,
  CARD_DESCRIPTION_LENGTH,
  MAX_LIKE_QUESTION,
  myLikesQuestionSchema,
  myLikesSchema,
  publicBotCardOf,
  publicBotCardSchema,
  type PublicBot
} from '../../src/index.js'

const ID = '00000000-0000-4000-8000-0000000000b1'

const view = (change: Partial<PublicBot> = {}): PublicBot =>
  ({
    id: ID,
    name: 'News',
    tags: ['news'],
    description: 'A short one',
    language: 'uk',
    image: null,
    coverImage: null,
    coverColor: 'teal',
    publishedAt: '2026-12-01T10:00:00.000Z',
    lastRunAt: '2026-12-23T23:59:59.000Z',
    author: null,
    likes: 4,
    promoted: true,
    settings: {},
    ...change
  }) as unknown as PublicBot

describe('the likes of the bots library (task 25.5)', () => {
  it('ask about a page of bots at most, and about at least one', () => {
    expect(myLikesQuestionSchema.safeParse({ botIds: [] }).success).toBe(false)
    expect(
      myLikesQuestionSchema.safeParse({ botIds: Array.from({ length: MAX_LIKE_QUESTION }, () => ID) }).success
    ).toBe(true)
    expect(
      myLikesQuestionSchema.safeParse({ botIds: Array.from({ length: MAX_LIKE_QUESTION + 1 }, () => ID) }).success
    ).toBe(false)
    expect(myLikesQuestionSchema.safeParse({ botIds: ['not-an-id'] }).success).toBe(false)
    expect(myLikesQuestionSchema.safeParse({ botIds: [ID], more: 1 }).success).toBe(false)
  })

  it('are answered with the state of the user and the count, and no one else', () => {
    expect(botLikeSchema.parse({ liked: true, likes: 3 })).toEqual({ liked: true, likes: 3 })
    expect(myLikesSchema.parse({ liked: [ID], own: [] })).toEqual({ liked: [ID], own: [] })
  })

  it('make the card of a bot out of its public view, as the list does', () => {
    const card = publicBotCardOf(view({ description: 'word '.repeat(80) }))

    expect(publicBotCardSchema.parse(card)).toEqual(card)
    expect(card.description.length).toBeLessThanOrEqual(CARD_DESCRIPTION_LENGTH + 1)
    expect(card.description.endsWith('…')).toBe(true)
    expect(card).toMatchObject({ id: ID, name: 'News', likes: 4, promoted: true, lastRunDay: '2026-12-23' })
    expect(publicBotCardOf(view({ lastRunAt: null })).lastRunDay).toBeNull()
  })

  it('cut a text at a word, or in the middle of a word that has no space, and keep a short one', () => {
    expect(beginningOf('  A   short\none  ')).toBe('A short one')
    expect(beginningOf('one two three four', 12)).toBe('one two…')
    expect(beginningOf('x'.repeat(30), 10)).toBe(`${'x'.repeat(10)}…`)
  })
})
