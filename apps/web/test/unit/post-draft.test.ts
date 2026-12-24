import {
  isGenerated,
  newFooterLine,
  postDraftOf,
  previewRequestOf,
  type PostDraft,
  type TemplateDraft,
  withPost
} from '../../src/lib/bots/post-draft'
import { type PostProblems, postProblemsOf, topicLimitField } from '../../src/lib/bots/post-problems'
import { richConfiguration as rich } from './bot-fixture'

const draft = postDraftOf(rich)
const [main, second] = draft.destinations
if (main === undefined || second === undefined) throw new Error('The fixture has no destinations')

const withTemplate = (part: Partial<TemplateDraft>): PostDraft => ({
  ...draft,
  destinations: [{ ...main, template: { ...main.template, ...part } }, second]
})
const problemsOf = (changed: PostDraft): PostProblems => postProblemsOf(changed, withPost(rich, changed))
const NO_LINE = { text: '', style: 'plain', upperCase: false } as const

describe("a bot's post in the editor", () => {
  it('holds every part of each template, an empty text for what one leaves out', () => {
    expect(draft).toMatchObject({
      language: 'uk',
      topics: [{ name: 'Energy', icon: '⚡', note: '' }, { icon: '', note: 'big cities' }, { icon: '' }],
      destinations: [
        {
          channel: '@news_channel',
          template: {
            header: { text: 'News of {date}', style: 'bold', upperCase: true },
            summary: NO_LINE,
            item: { linked: 'source', emoji: '▪️' },
            footer: [
              { prompt: 'Kind words for the {partOfDay}', maxLength: '150' },
              { prompt: '', maxLength: '' }
            ],
            mediaKind: 'photo'
          }
        },
        { template: { item: { linked: '', emoji: '' }, footer: [], mediaKind: '', mediaUrl: '' } }
      ]
    })
  })

  it('goes back to the same configuration when nothing is changed', () => {
    expect(withPost(rich, draft)).toEqual(rich)
    expect(problemsOf(draft)).toEqual({})
  })

  it('maps the changed lines, leaves out what is empty, and keeps what it does not show', () => {
    const changed: PostDraft = {
      ...withTemplate({
        subheader: NO_LINE,
        summary: { ...NO_LINE, text: ' In short: ' },
        item: { ...NO_LINE, text: '{title}', linked: 'title', emoji: ' ' },
        footer: [{ ...newFooterLine(), text: '#changed', prompt: 'left over' }],
        mediaKind: ''
      }),
      language: 'en',
      topics: draft.topics.map((topic) => ({ ...topic, icon: ' 🔥 ', note: '' }))
    }

    const saved = withPost(rich, changed)

    expect(saved.language).toBe('en')
    expect(saved.topics.map(({ icon, note }) => [icon, note])).toEqual(rich.topics.map(() => ['🔥', undefined]))
    expect(saved.topics[2]?.fixedItems).toEqual(rich.topics[2]?.fixedItems)
    const template = saved.destinations[0]?.template
    expect(template).not.toHaveProperty('subheader')
    expect(template).not.toHaveProperty('media')
    expect(template).toMatchObject({
      summary: { text: 'In short:', style: 'plain' },
      item: { text: '{title}', style: 'plain', linked: 'title' },
      footer: [{ text: '#changed', style: 'plain' }]
    })
    // The prompt of a line with no place for its answer is not saved
    expect(template?.footer[0]).not.toHaveProperty('prompt')
    expect(saved.destinations[1]).toEqual(rich.destinations[1])
    expect(postProblemsOf(changed, saved)).toEqual({})
  })

  it('saves the most items of a post and the notes on the language, one a line', () => {
    const saved = withPost(rich, { ...draft, itemLimit: '5', languageNotes: ' Plain words \n\nNo calques\n' })

    expect(saved).toMatchObject({ itemLimit: 5, languageNotes: ['Plain words', 'No calques'] })
    expect(postDraftOf(saved)).toMatchObject({ itemLimit: '5', languageNotes: 'Plain words\nNo calques' })
  })

  it('saves the limit of a topic only when it is set, and reads an absent one as empty (I-189)', () => {
    const [first, ...others] = draft.topics
    if (first === undefined) throw new Error('The fixture has a topic')
    const limited = withPost(rich, { ...draft, topics: [{ ...first, itemLimit: ' 4 ' }, ...others] })

    expect(limited.topics[0]).toMatchObject({ itemLimit: 4 })
    expect(limited.topics.slice(1).map((topic) => 'itemLimit' in topic)).toEqual(others.map(() => false))
    expect(postDraftOf(limited).topics.map(({ itemLimit }) => itemLimit)).toEqual(['4', ...others.map(() => '')])
    // The stored settings of a topic with no limit hold no such field, so that the version before reads them
    expect(withPost(rich, draft).topics.map((topic) => 'itemLimit' in topic)).toEqual(rich.topics.map(() => false))
  })

  it('refuses a limit of a topic that the contract does not take, naming the topic', () => {
    const [first, ...others] = draft.topics
    if (first === undefined) throw new Error('The fixture has a topic')
    for (const itemLimit of ['0', '1.5', '301', 'x'])
      expect(problemsOf({ ...draft, topics: [{ ...first, itemLimit }, ...others] })).toEqual({
        [topicLimitField(first.id)]: 'itemLimit'
      })
    expect(problemsOf({ ...draft, topics: [{ ...first, itemLimit: '300' }, ...others] })).toEqual({})
  })

  it('refuses a number of items that the contract does not take', () => {
    for (const itemLimit of ['', '0', '1.5', '301', 'x'])
      expect(problemsOf({ ...draft, itemLimit })).toEqual({ itemLimit: 'itemLimit' })
    expect(problemsOf({ ...draft, itemLimit: '300' })).toEqual({})
  })

  it('leaves alone a topic and a destination that it was not given', () => {
    const saved = withPost(rich, { ...draft, topics: [], destinations: [] })

    expect(saved.destinations).toEqual(rich.destinations)
    expect(saved.topics[0]).not.toHaveProperty('icon')
  })

  it('asks for a preview of what is not saved yet', () => {
    const changed = withTemplate({ header: { ...NO_LINE, text: 'Changed' } })
    const [shown] = changed.destinations
    if (shown === undefined) throw new Error('No destination')

    expect(previewRequestOf(rich, { ...changed, language: 'en' }, shown)).toMatchObject({
      language: 'en',
      timeZone: 'Europe/Kyiv',
      topics: [{ id: 'energy' }, { id: 'local' }, { id: 'economy' }],
      template: { header: { text: 'Changed' } }
    })
  })

  it('knows a line that the language model writes by its text', () => {
    expect(isGenerated({ ...NO_LINE, text: '💬 {generated}' })).toBe(true)
    expect(isGenerated({ ...NO_LINE, text: 'generated' })).toBe(false)
  })
})

describe('the problems of a template', () => {
  const generated = { ...newFooterLine(), key: 'g', text: '{generated}' }

  it('name the line and what is wrong with its text, its link and its media', () => {
    expect(
      problemsOf(
        withTemplate({
          header: NO_LINE,
          topic: { ...NO_LINE, text: '{title}' },
          item: { ...NO_LINE, text: '{title}', linked: 'source', emoji: '' },
          footer: [{ ...newFooterLine(), key: 'f', text: ' ' }],
          mediaUrl: 'http://example.com/a.jpg'
        })
      )
    ).toEqual({
      'main/header.text': 'empty',
      'main/topic.text': 'placeholder',
      'main/item.linked': 'linked',
      'main/f.text': 'empty',
      'main/media.url': 'mediaUrl'
    })
    expect(
      problemsOf(withTemplate({ item: { ...NO_LINE, text: '{title} {nothing}', linked: '', emoji: '' } }))
    ).toEqual({
      'main/item.text': 'placeholder'
    })
  })

  it('name what is wrong with a line that the language model writes', () => {
    expect(problemsOf(withTemplate({ footer: [generated] }))).toEqual({ 'main/g.prompt': 'prompt' })
    expect(
      problemsOf(
        withTemplate({ footer: [{ ...generated, prompt: 'Words of {nothing}', fallback: '', maxLength: '2000' }] })
      )
    ).toEqual({ 'main/g.prompt': 'promptPlaceholder', 'main/g.fallback': 'fallback', 'main/g.maxLength': 'maxLength' })
    const whole = { ...generated, prompt: 'Kind words', fallback: 'Take care' }
    expect(problemsOf(withTemplate({ footer: [whole, { ...whole, key: 'h' }] }))).toEqual({
      'main/h.prompt': 'onePrompt'
    })
  })

  it('leave out what the editor does not show', () => {
    const odd = {
      ...rich,
      timeZone: 'Nowhere',
      destinations: rich.destinations.map((one) => ({ ...one, channel: 'x' }))
    }
    const extra = { ...odd, destinations: [{ ...odd.destinations[0], template: { ...main.template, extra: 1 } }] }

    expect(postProblemsOf(draft, odd)).toEqual({})
    expect(
      Object.keys(postProblemsOf(draft, extra as unknown as typeof rich)).some((field) => field.includes('extra'))
    ).toBe(false)
  })
})
