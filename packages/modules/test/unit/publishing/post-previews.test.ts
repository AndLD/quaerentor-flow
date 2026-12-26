import type { PostPreviewRequest, PostTemplate } from '@quaerentor/contracts'
import { PostPreviews } from '../../../src/publishing/application/post-previews.js'
import { PostPreviewsController } from '../../../src/publishing/interfaces/post-previews.controller.js'
import { ownerConfiguration } from '../../support/owner-configuration.js'

const at = new Date('2026-12-16T07:00:00Z')
const previews = new PostPreviews({ now: () => at })
const [owner] = ownerConfiguration.destinations
if (owner === undefined) throw new Error('The owner has no destination')
const { language, timeZone, topics } = ownerConfiguration
const request: PostPreviewRequest = { language, timeZone, topics, template: owner.template }

const textOf = (changed: PostPreviewRequest): string => {
  const preview = previews.of(changed)
  if (!preview.ok) throw new Error(preview.error)
  return preview.value.messages.map(({ body }) => body).join('\n')
}

const plain: PostTemplate = {
  header: { text: 'News of {date}', style: 'plain' },
  topic: { text: '{icon} {name}', style: 'bold' },
  topicPart: { text: '{name}', style: 'plain' },
  item: { text: '{title} {summary}', style: 'plain' },
  footer: []
}

describe('the preview of a post', () => {
  it("shows the owner's template with sample items of every topic, part and fixed item", () => {
    const text = textOf(request)

    expect(text).toContain('<b>🇺🇦 ГОЛОВНЕ ЗА 16 ГРУДНЯ</b>')
    for (const { name, parts } of topics) {
      expect(text).toContain(name)
      for (const part of parts) expect(text).toContain(`<u>${part.name}</u>`)
    }
    expect(text).toContain('<blockquote><b>⚠️ Коротко:</b> тут мовна модель')
    expect(text).toContain('<code>120 тисяч</code> людей з <u>1 січня</u> (08:00)')
    // The fixed item: its text with no value yet, and its own label
    expect(text).toMatch(/НБУ: долар — <code>…<\/code> грн.*НБУ<\/a>/)
    // The generated line shows its fallback, as no model is asked
    expect(text).toContain('<tg-spoiler>💬 Бережіть себе')
  })

  it('is in the language and the time zone of the bot, and escapes what its user wrote', () => {
    const text = textOf({
      language: 'en',
      timeZone: 'Asia/Tokyo',
      topics: [{ id: 'a', name: 'A & <b>', parts: [], fixedItems: [] }],
      template: { ...plain, item: { text: '{title} {time} {summary}', style: 'plain' } }
    })

    // 07:00 UTC on Wednesday the 16th is 16:00 in Tokyo, the same day
    expect(text).toContain('News of 16 December')
    expect(text).toContain('<b>A &amp; &lt;b&gt;</b>')
    expect(text).toContain('120 thousand</code> people from <u>1 January</u> 15:00 What the item says')
  })

  it('writes the sample of a bot in Russian with its dates and its words (I-92)', () => {
    const text = textOf({
      language: 'ru',
      timeZone: 'Asia/Tokyo',
      topics: [{ id: 'a', name: 'Тема', parts: [], fixedItems: [] }],
      template: { ...plain, item: { text: '{title} {time} {summary}', style: 'plain' } }
    })

    expect(text).toContain('News of 16 декабря')
    expect(text).toContain('<code>120 тысяч</code> человек с <u>1 января</u> 15:00 Краткое содержание находки.')
  })

  it.each([
    [
      'fr',
      'News of 16 décembre',
      'Exemple : le changement concernera <code>120 000 personnes</code> à partir du <u>1er janvier</u> 15:00 Ce que dit l’élément, en bref.'
    ],
    [
      'de',
      'News of 16. Dezember',
      'Beispiel: Die Änderung betrifft ab dem <u>1. Januar</u> <code>120 000 Menschen</code> 15:00 Was der Eintrag sagt, in Kürze.'
    ],
    [
      'pl',
      'News of 16 grudnia',
      'Przykład: zmiana dotknie <code>120 tysięcy osób</code> od <u>1 stycznia</u> 15:00 Co mówi ta pozycja, w skrócie.'
    ]
  ] as const)('writes the sample of a bot in %s with its dates and its words (task 26.6)', (language, header, item) => {
    const text = textOf({
      language,
      timeZone: 'Asia/Tokyo',
      topics: [{ id: 'a', name: 'Topic', parts: [], fixedItems: [] }],
      template: { ...plain, item: { text: '{title} {time} {summary}', style: 'plain' } }
    })

    expect(text).toContain(header)
    expect(text).toContain(item)
    expect(text).not.toMatch(/\p{Script=Cyrillic}/u)
  })

  it('sends the media first, and a long post as several messages', () => {
    const media = { kind: 'photo' as const, url: 'https://example.com/a.jpg' }
    const many = Array.from({ length: 60 }, (_, index) => ({
      id: `t${String(index)}`,
      name: 'Topic',
      parts: [],
      fixedItems: []
    }))

    const preview = previews.of({ language: 'en', timeZone: 'UTC', topics: many, template: { ...plain, media } })

    const kinds = preview.ok ? preview.value.messages.map(({ kind }) => kind) : []
    expect(kinds.slice(0, 3)).toEqual(['photo', 'text', 'text'])
  })

  it("labels a fixed item of a search with the sample's source", () => {
    const search = {
      kind: 'search' as const,
      id: 'losses',
      position: 1,
      text: 'Count {count}',
      subject: ['count'],
      query: 'count',
      description: 'the count',
      sources: [],
      lookBackHours: 24,
      fields: [{ name: 'count', type: 'number' as const, description: 'the count', decimalComma: false }]
    }

    expect(
      textOf({
        language: 'en',
        timeZone: 'UTC',
        topics: [{ id: 'a', name: 'A', parts: [], fixedItems: [search] }],
        template: { ...plain, item: { text: '{emoji} {title} · {source}', style: 'plain', emoji: '▪️' } }
      })
    ).toContain('▪️ Count … · example.com')
  })

  it('refuses a line that no message holds, and lets any other failure out', () => {
    const controller = new PostPreviewsController(previews)
    const long = { ...request, template: { ...plain, header: { text: 'x'.repeat(5000), style: 'plain' as const } } }

    expect(previews.of(long)).toMatchObject({
      ok: false,
      error: expect.stringContaining('a line of the post') as string
    })
    expect(() => controller.preview(long)).toThrow('a line of the post')
    expect(controller.preview({ ...request, template: plain }).messages).toHaveLength(1)
    // A time zone that the contract's schema refuses
    expect(() => previews.of({ ...request, timeZone: 'Nowhere' })).toThrow(RangeError)
  })
})
