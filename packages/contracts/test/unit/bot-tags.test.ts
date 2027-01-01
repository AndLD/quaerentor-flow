import { readFileSync } from 'node:fs'
import {
  botConfigurationSchema,
  botImageSlotSchema,
  botProfileSchema,
  MAX_TAG_LENGTH,
  MAX_TAGS_OF_A_BOT,
  tagKeyOf,
  tagsSchema,
  tagSuggestionsSchema,
  updateBotProfileSchema
} from '../../src/index.js'

const owner = JSON.parse(
  readFileSync(new URL('../fixtures/owner-configuration.json', import.meta.url), 'utf8')
) as Record<string, unknown>

describe('the tags of a bot (task 25.1)', () => {
  it('are empty by default, so that every stored bot is still read', () => {
    expect(botConfigurationSchema.parse(owner).tags).toEqual([])
    expect(tagsSchema.parse(undefined)).toEqual([])
  })

  it('are words of letters, digits, spaces, hyphens and underscores, as many as the limit and as long', () => {
    expect(
      botConfigurationSchema.parse({ ...owner, tags: ['news', 'Київ', 'two words', 'a-b_c', '2026'] }).tags
    ).toHaveLength(5)
    for (const tag of ['', '  ', '#news', 'https://x.example', 'a'.repeat(MAX_TAG_LENGTH + 1), '-first']) {
      expect(botConfigurationSchema.safeParse({ ...owner, tags: [tag] }).success).toBe(false)
    }
    const many = Array.from({ length: MAX_TAGS_OF_A_BOT + 1 }, (_tag, index) => `tag${String(index)}`)
    expect(botConfigurationSchema.safeParse({ ...owner, tags: many }).success).toBe(false)
    expect(botConfigurationSchema.safeParse({ ...owner, tags: many.slice(1) }).success).toBe(true)
  })

  it('are the same tag in another case, which a bot holds once', () => {
    expect(tagKeyOf('  News  ')).toBe('news')
    expect(tagKeyOf('Two   Words')).toBe('two words')
    expect(tagKeyOf('КИЇВ')).toBe(tagKeyOf('київ'))
    expect(tagsSchema.safeParse(['News', 'news']).success).toBe(false)
  })
})

describe('the public profile of a bot (task 25.1)', () => {
  it('takes a change of the switch, the author, the description and a colour of the list, never anything else', () => {
    expect(
      updateBotProfileSchema.parse({ published: true, anonymous: false, description: ' Hi ', coverColor: 'teal' })
    ).toEqual({
      published: true,
      anonymous: false,
      description: 'Hi',
      coverColor: 'teal'
    })
    expect(updateBotProfileSchema.safeParse({ coverColor: null }).success).toBe(true)
    // The channels shown on the page are the whole set that is on, each a destination of the bot with a name and a link that the owner typed (I-243)
    expect(updateBotProfileSchema.safeParse({ channels: [] }).success).toBe(true)
    expect(
      updateBotProfileSchema.parse({
        channels: [{ destinationId: 'club', name: ' The club ', link: ' https://t.me/+AbCdEf123456 ' }]
      })
    ).toEqual({ channels: [{ destinationId: 'club', name: 'The club', link: 'https://t.me/+AbCdEf123456' }] })
    for (const body of [
      {},
      { coverColor: 'pink-ish' },
      { blockedReason: 'x' },
      { review: 'approved' },
      { description: 'x'.repeat(1001) },
      { autoUpdate: 'yes' },
      { channels: [{ destinationId: 'main', unknown: true }] },
      { channels: [{ destinationId: 'Not An Id' }] },
      { channels: [{ destinationId: 'main', name: 'x'.repeat(65) }] },
      { channels: Array.from({ length: 11 }, (_, number) => ({ destinationId: `c${String(number)}` })) }
    ]) {
      expect(updateBotProfileSchema.safeParse(body).success).toBe(false)
    }
  })

  it('is told to its owner with what keeps it from being seen', () => {
    expect(
      botProfileSchema.safeParse({
        botId: '00000000-0000-4000-8000-000000000001',
        published: false,
        publishedAt: null,
        anonymous: false,
        description: '',
        image: null,
        coverImage: null,
        coverColor: null,
        review: 'none',
        reviewReason: null,
        reviewRequired: false,
        blocked: false,
        blockedReason: null,
        mayPublish: true,
        mayPublishReason: null,
        public: false,
        blockedBy: null,
        authorName: null,
        imagesAvailable: true,
        hideRuns: false,
        autoUpdate: true,
        channels: [],
        snapshot: {
          publicAt: null,
          waitingAt: null,
          differences: ['name'],
          rejectedReason: null,
          hiddenRuns: 0,
          automatic: false,
          locked: false
        }
      }).success
    ).toBe(true)
  })

  it('has two slots for pictures and nothing else, and a list of tags as the suggestions', () => {
    expect(botImageSlotSchema.options).toEqual(['image', 'cover'])
    expect(botImageSlotSchema.safeParse('banner').success).toBe(false)
    expect(tagSuggestionsSchema.safeParse({ tags: ['news', 'sport'] }).success).toBe(true)
    expect(tagSuggestionsSchema.safeParse({ tags: [1] }).success).toBe(false)
  })
})
