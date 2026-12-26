import { composeDigest } from '../../../../src/writing/domain/digest.js'
import type { Digest } from '../../../../src/writing/domain/digest.js'
import { MediaKind } from '../../../../src/writing/domain/media-kind.js'
import type { PostTemplate } from '../../../../src/writing/domain/post-template.js'
import { HighlightKind } from '../../../../src/writing/domain/post-writing.js'
import { PostBlockKind } from '@quaerentor/kernel'
import { escapeHtml, type PostLanguage, renderPost } from '../../../../src/writing/domain/render-post.js'
import type { Topic } from '../../../../src/writing/domain/topic.js'
import { aFilledFixedItem } from '../../../support/writing/builders/fixed-item.js'
import { anItem } from '../../../support/writing/builders/item.js'

const topics: Topic[] = [
  { id: 'economy', name: 'Економіка, фінанси та світ', icon: '💰', parts: [] },
  {
    id: 'local',
    name: 'Локальні',
    icon: '📍',
    note: 'великі міста',
    parts: [
      { id: 'cities', name: 'Міста та влада' },
      { id: 'systemic', name: 'Системні зміни' }
    ]
  }
]

/** The template of the owner's draft, as `config/post-template.json` gives it. */
const template: PostTemplate = {
  header: { text: '🇺🇦 Головне за {date}', style: 'bold', upperCase: true },
  subheader: { text: '{weekday} · дайджест новин', style: 'italic' },
  topic: { text: '{icon} {name}', style: 'bold' },
  topicNote: { text: '· {note}', style: 'italic' },
  topicPart: { text: '{name}', style: 'underline' },
  item: { text: '{emoji} {title} · {source}', style: 'plain', linked: 'source', emoji: '▪️' },
  footer: [
    { text: '💬 Бережіть себе', style: 'spoiler' },
    { text: '#дайджест #Україна', style: 'plain' }
  ]
}

// 22:30 UTC on Tuesday the 1st is already Wednesday the 2nd in Kyiv
const times = {
  at: new Date('2026-12-01T22:30:00Z'),
  window: { from: new Date('2026-12-01T17:54:00Z'), to: new Date('2026-12-01T22:30:00Z') },
  timeZone: 'Europe/Kyiv',
  language: 'uk' as const
}

function digestOf(...items: Parameters<typeof anItem>[0][]): Digest {
  const digest = composeDigest(
    items.map((item) => anItem(item)),
    topics,
    30
  )
  if (digest === undefined) {
    throw new Error('the fixture makes a digest')
  }
  return digest
}

const fixtureDigest = (): Digest =>
  digestOf(
    { id: 'rate', title: 'НБУ зберіг ставку', source: 'НБУ', link: 'https://bank.gov.ua/a?x=1&y=2', importance: 3 },
    { id: 'euro', title: 'Курс євро', source: 'Мінфін', link: 'https://minfin.ua/euro', importance: 2 },
    {
      id: 'metro',
      title: 'Київ відкрив <нову> станцію & депо',
      source: 'КМДА',
      link: 'https://kyivcity.gov.ua/m',
      placement: { topicId: 'local', partId: 'cities' },
      importance: 2
    },
    {
      id: 'bridge',
      title: 'Міст у Дніпрі',
      source: 'Dnipro "media"',
      link: 'https://dnipro.media/b',
      placement: { topicId: 'local', partId: 'cities' },
      importance: 1
    },
    {
      id: 'tariff',
      title: 'Новий тариф',
      source: 'НКРЕКП',
      link: 'https://nerc.gov.ua/t',
      placement: { topicId: 'local', partId: 'systemic' }
    }
  )

describe('renderPost', () => {
  it('lays the post out as the owner draft: header, a collapsed quote per topic, the source as the link, no empty line between items, a footer', () => {
    expect(renderPost(fixtureDigest(), template, times)).toEqual({
      blocks: [
        {
          kind: PostBlockKind.Lines,
          lines: ['<b>🇺🇦 ГОЛОВНЕ ЗА 2 ГРУДНЯ</b>', '<i>Середа · дайджест новин</i>']
        },
        {
          kind: PostBlockKind.Quote,
          heading: '<b>💰 Економіка, фінанси та світ</b>',
          lines: [
            '▪️ НБУ зберіг ставку · <a href="https://bank.gov.ua/a?x=1&amp;y=2">НБУ</a>',
            '▪️ Курс євро · <a href="https://minfin.ua/euro">Мінфін</a>'
          ]
        },
        {
          kind: PostBlockKind.Quote,
          heading: '<b>📍 Локальні</b> <i>· великі міста</i>',
          lines: [
            '<u>Міста та влада</u>',
            '▪️ Київ відкрив &lt;нову&gt; станцію &amp; депо · <a href="https://kyivcity.gov.ua/m">КМДА</a>',
            '▪️ Міст у Дніпрі · <a href="https://dnipro.media/b">Dnipro &quot;media&quot;</a>',
            '<u>Системні зміни</u>',
            '▪️ Новий тариф · <a href="https://nerc.gov.ua/t">НКРЕКП</a>'
          ]
        },
        {
          kind: PostBlockKind.Lines,
          lines: ['<tg-spoiler>💬 Бережіть себе</tg-spoiler>', '#дайджест #Україна']
        }
      ]
    })
  })

  describe('with a generated line in the footer (task 6.14)', () => {
    const generated: PostTemplate = {
      ...template,
      footer: [
        { text: '💬 {generated} · {date}', style: 'spoiler', prompt: 'Добрі слова', fallback: 'Бережіть <себе>' },
        { text: '#дайджест', style: 'plain' }
      ]
    }
    const footerOf = (writing?: Parameters<typeof renderPost>[3]): unknown =>
      renderPost(fixtureDigest(), generated, times, writing).blocks.at(-1)

    it('shows the text the model wrote, escaped and with no placeholder of its own', () => {
      expect(footerOf({ items: new Map(), generatedText: 'Ви <b>сильні</b> {date}' })).toEqual({
        kind: PostBlockKind.Lines,
        lines: ['<tg-spoiler>💬 Ви &lt;b&gt;сильні&lt;/b&gt; {date} · 2 грудня</tg-spoiler>', '#дайджест']
      })
    })

    it('shows the fallback without one', () => {
      expect(footerOf()).toMatchObject({
        lines: ['<tg-spoiler>💬 Бережіть &lt;себе&gt; · 2 грудня</tg-spoiler>', '#дайджест']
      })
    })
  })

  it('leaves out what the template or the topic does not give: the line under the header, the note, the icon, the emoji and the footer', () => {
    const rendered = renderPost(
      digestOf({ id: 'one', title: 'Одна новина', source: 'A & B', link: 'https://example.com/1' }),
      {
        header: { text: 'Новини за {date}', style: 'bold' },
        topic: { text: '{icon} {name}', style: 'bold' },
        topicPart: { text: '{name}', style: 'italic' },
        item: { text: '{emoji} {title} ({source})', style: 'plain', linked: 'title' }
      },
      times
    )
    expect(rendered).toEqual({
      blocks: [
        { kind: PostBlockKind.Lines, lines: ['<b>Новини за 2 грудня</b>'] },
        {
          kind: PostBlockKind.Quote,
          heading: '<b>💰 Економіка, фінанси та світ</b>',
          lines: ['<a href="https://example.com/1">Одна новина</a> (A &amp; B)']
        }
      ]
    })
  })

  it('shows a topic without an icon, and a topic note only when the template gives its line', () => {
    const bare: Topic[] = [{ id: 'economy', name: 'Економіка', note: 'світ', parts: [] }]
    const digest = composeDigest([anItem({ title: 'Т' })], bare, 30) as Digest
    const withoutNote: PostTemplate = { ...template, topicNote: undefined }
    expect(renderPost(digest, template, times).blocks[1]).toMatchObject({ heading: '<b>Економіка</b> <i>· світ</i>' })
    expect(renderPost(digest, withoutNote, times).blocks[1]).toMatchObject({ heading: '<b>Економіка</b>' })
  })

  it('shows the summary, styles an item, and keeps the media', () => {
    const rendered = renderPost(
      digestOf({ summary: 'Ставка — 15,5 %', source: 'A & B' }),
      {
        ...template,
        header: { text: '<Дайджест> {weekday}', style: 'plain' },
        subheader: undefined,
        item: { text: '{title}: {summary} {source}', style: 'italic', linked: 'source' },
        footer: [{ text: 'Станом на {date}', style: 'underline' }],
        media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' }
      },
      times
    )
    expect(rendered).toEqual({
      blocks: [
        { kind: PostBlockKind.Lines, lines: ['&lt;Дайджест&gt; Середа'] },
        {
          kind: PostBlockKind.Quote,
          heading: '<b>💰 Економіка, фінанси та світ</b>',
          lines: ['<i>Новина item-1: Ставка — 15,5 % <a href="https://example.com/news/item-1">A &amp; B</a></i>']
        },
        { kind: PostBlockKind.Lines, lines: ['<u>Станом на 2 грудня</u>'] }
      ],
      media: { kind: MediaKind.Photo, url: 'https://example.com/cover.jpg' }
    })
  })

  it('leaves a placeholder the line does not fill empty', () => {
    const rendered = renderPost(
      digestOf({ title: 'Без посилання' }),
      { ...template, header: { text: 'Огляд {name}', style: 'plain' }, subheader: undefined },
      times
    )
    expect(rendered.blocks[0]).toEqual({ kind: PostBlockKind.Lines, lines: ['Огляд'] })
  })
})

describe('renderPost with what the model writes (task 6.11)', () => {
  const withSummary: PostTemplate = { ...template, summary: { text: '⚠️ Коротко:', style: 'bold' } }
  const digest = (): Digest =>
    digestOf({ id: 'rate', title: 'Долар — 45,21 грн до 31 грудня', source: 'НБУ', link: 'https://bank.gov.ua/r' })

  it('puts the summary in a quote after the header, behind the label, escaped and with its highlights', () => {
    const post = renderPost(digest(), withSummary, times, {
      items: new Map(),
      summary: {
        text: 'Курс <долара> — 45,21 & більше, до 31 грудня',
        highlights: [
          { kind: HighlightKind.Number, text: '45,21' },
          { kind: HighlightKind.Date, text: 'до 31 грудня' }
        ]
      }
    })

    expect(post.blocks[1]).toEqual({
      kind: PostBlockKind.Lines,
      lines: [
        '<blockquote><b>⚠️ Коротко:</b> Курс &lt;долара&gt; — <code>45,21</code> &amp; більше, <u>до 31 грудня</u></blockquote>'
      ]
    })
    expect(post.blocks[2]).toMatchObject({ kind: PostBlockKind.Quote })
  })

  it('leaves the summary out when the template has no label for it, or the model wrote none', () => {
    const summary = { text: 'Підсумок', highlights: [] }
    expect(renderPost(digest(), template, times, { items: new Map(), summary }).blocks).toHaveLength(3)
    expect(renderPost(digest(), withSummary, times).blocks).toHaveLength(3)
  })

  it("shows the item's emoji and the highlights of its title, inside the link when the title is linked", () => {
    const writing = {
      items: new Map([
        [
          'rate',
          {
            emoji: '💵',
            highlights: [
              { kind: HighlightKind.Number, text: '45,21' },
              { kind: HighlightKind.Date, text: '31 грудня' }
            ]
          }
        ]
      ])
    }
    const shown = renderPost(digest(), template, times, writing)
    expect(shown.blocks[1]).toMatchObject({
      lines: ['💵 Долар — <code>45,21</code> грн до <u>31 грудня</u> · <a href="https://bank.gov.ua/r">НБУ</a>']
    })

    const linked = renderPost(digest(), { ...template, item: { ...template.item, linked: 'title' } }, times, writing)
    expect(linked.blocks[1]).toMatchObject({
      lines: ['💵 <a href="https://bank.gov.ua/r">Долар — <code>45,21</code> грн до <u>31 грудня</u></a> · НБУ']
    })
  })

  it("keeps the template's emoji for an item the model wrote none for, and highlights a title in capitals", () => {
    const capitals: PostTemplate = { ...template, item: { ...template.item, upperCase: true } }
    const post = renderPost(digest(), capitals, times, {
      items: new Map([['rate', { highlights: [{ kind: HighlightKind.Date, text: 'до 31 грудня' }] }]])
    })

    expect(post.blocks[1]).toMatchObject({
      lines: ['▪️ ДОЛАР — 45,21 ГРН <u>ДО 31 ГРУДНЯ</u> · <a href="https://bank.gov.ua/r">НБУ</a>']
    })
  })
})

describe('renderPost with fixed items (task 8.6)', () => {
  const quoteOf = (digest: Digest, model: PostTemplate = template): string[] => {
    const block = renderPost(digest, model, times).blocks.find((entry) => entry.kind === PostBlockKind.Quote)
    return block?.kind === PostBlockKind.Quote ? [...block.lines] : []
  }
  const digestWith = (...fixed: ReturnType<typeof aFilledFixedItem>[]): Digest => {
    const digest = composeDigest(
      [
        anItem({ id: 'a', title: 'Перша', source: 'А', link: 'https://a.ua/1', importance: 3 }),
        anItem({ id: 'b', title: 'Друга', source: 'Б', link: 'https://b.ua/2', importance: 2 })
      ],
      topics,
      30,
      fixed
    )
    if (digest === undefined) {
      throw new Error('the fixture makes a digest')
    }
    return digest
  }
  const NBU_LINE =
    '💵 НБУ: долар — <code>45,21</code> грн, євро — <code>49,11</code> грн · <a href="https://bank.gov.ua/ua/markets/exchangerates?date=04.12.2026&amp;period=daily">НБУ</a>'

  it('shows the item by the item line, first by default: its emoji, its values highlighted, its label linked', () => {
    expect(quoteOf(digestWith(aFilledFixedItem()))).toEqual([
      NBU_LINE,
      '▪️ Перша · <a href="https://a.ua/1">А</a>',
      '▪️ Друга · <a href="https://b.ua/2">Б</a>'
    ])
  })

  it('puts an item at its position, and after the last item when the topic has fewer', () => {
    const lines = quoteOf(
      digestWith(
        aFilledFixedItem({ id: 'mid', position: 2, label: 'М' }),
        aFilledFixedItem({ id: 'end', position: 9, label: 'К' })
      )
    )
    expect(lines.map((line) => /">(.)<\/a>$/.exec(line)?.[1])).toEqual(['А', 'М', 'Б', 'К'])
  })

  it('takes the template’s emoji for an item with none, escapes its text, and writes it in capitals as the line does', () => {
    const item = aFilledFixedItem({
      emoji: undefined,
      text: [{ text: 'a < b ' }, { text: '1', kind: HighlightKind.Date }]
    })
    const capitals: PostTemplate = {
      ...template,
      item: { ...template.item, text: '{emoji} {title} {summary}', upperCase: true }
    }
    expect(quoteOf(digestWith(item), capitals)[0]).toBe('▪️ A &lt; B <u>1</u>')
  })
})

describe('escapeHtml', () => {
  it('escapes the characters Telegram reads as HTML', () => {
    expect(escapeHtml('a < b & c > "d"')).toBe('a &lt; b &amp; c &gt; &quot;d&quot;')
  })
})

describe('renderPost: the span of the news and the time of each item (task 6.13)', () => {
  const dated: PostTemplate = {
    header: { text: 'Головне за {date}', style: 'bold', upperCase: true },
    subheader: { text: '{weekday} · з {fromTime} {fromDate}', style: 'italic' },
    topic: { text: '{name}', style: 'bold' },
    topicPart: { text: '{name}', style: 'italic' },
    item: { text: '{emoji} {title} ({time}) · {source}', style: 'plain', emoji: '▪️' },
    footer: [{ text: 'з {fromTime} {fromDate}', style: 'plain' }]
  }
  const economy = { id: 'one', title: 'Новина', source: 'А', link: 'https://a.ua/1' }
  const linesOf = (at: string, from: string, template = dated, publishedAt = '2026-12-06T12:05:00Z'): string[] =>
    renderPost(digestOf({ ...economy, publishedAt: new Date(publishedAt) }), template, {
      at: new Date(at),
      window: { from: new Date(from), to: new Date(at) },
      timeZone: 'Europe/Kyiv',
      language: 'uk'
    }).blocks.flatMap((block) => block.lines)

  it('shows the day of the post and, under it, where its window starts on the day before, in Kyiv time', () => {
    expect(linesOf('2026-12-06T15:00:00Z', '2026-12-05T17:54:00Z')).toEqual([
      '<b>ГОЛОВНЕ ЗА 6 ГРУДНЯ</b>',
      '<i>Неділя · з 19:54 5 грудня</i>',
      '▪️ Новина (14:05) · А',
      'з 19:54 5 грудня'
    ])
  })

  it('shows the same day for a window that starts on it', () => {
    expect(linesOf('2026-12-06T15:00:00Z', '2026-12-06T05:00:00Z')[1]).toBe('<i>Неділя · з 07:00 6 грудня</i>')
  })

  it('keeps Kyiv time over the change to summer time', () => {
    const lines = linesOf('2027-03-28T06:00:00Z', '2027-03-28T00:30:00Z', dated, '2027-03-28T01:30:00Z')

    expect(lines[1]).toBe('<i>Неділя · з 02:30 28 березня</i>')
    expect(lines[2]).toBe('▪️ Новина (04:30) · А')
  })

  it.each([
    [
      'a window over two days',
      ['2026-12-08T22:46:00Z', '2026-12-08T17:00:00Z', '2026-12-08T22:46:00Z'],
      'Середа · з 19:00 8 грудня до 00:46 9 грудня, новини, що стосуються кожного'
    ],
    [
      'a window inside the day of the post',
      ['2026-12-09T08:01:00Z', '2026-12-09T05:00:00Z', '2026-12-09T08:00:00Z'],
      'Середа · з 07:00 до 10:00, новини, що стосуються кожного'
    ],
    [
      'a window over the end of a month',
      ['2026-12-01T05:00:00Z', '2026-11-30T17:00:00Z', '2026-12-01T05:00:00Z'],
      'Вівторок · з 19:00 30 листопада до 07:00 1 грудня, новини, що стосуються кожного'
    ],
    [
      'a window over the end of a year',
      ['2027-01-01T05:00:00Z', '2026-12-31T17:00:00Z', '2027-01-01T05:00:00Z'],
      'Пʼятниця · з 19:00 31 грудня до 07:00 1 січня, новини, що стосуються кожного'
    ],
    [
      'a post made after midnight of the day its window ends',
      ['2026-12-08T22:02:00Z', '2026-12-08T17:00:00Z', '2026-12-08T21:59:00Z'],
      'Середа · з 19:00 8 грудня до 23:59 8 грудня, новини, що стосуються кожного'
    ]
  ])('shows both ends of %s in Kyiv time (I-32)', (_case, [at, from, to], expected) => {
    const span: PostTemplate = {
      ...dated,
      subheader: { text: '{weekday} · з {since} до {until}, новини, що стосуються кожного', style: 'plain' }
    }
    const rendered = renderPost(digestOf(economy), span, {
      at: new Date(at ?? ''),
      window: { from: new Date(from ?? ''), to: new Date(to ?? '') },
      timeZone: 'Europe/Kyiv',
      language: 'uk'
    })

    expect(rendered.blocks[0]?.lines[1]).toBe(expected)
  })

  it.each([
    ['in parentheses', '{emoji} {title} ({time}) · {source}', '💵 45 · НБУ'],
    ['on its own', '{time} {title} · {source}', '45 · НБУ'],
    ['nowhere', '{title} · {source}', '45 · НБУ']
  ])('shows a fixed item with no time and no parentheses, the time %s', (_where, text, expected) => {
    const digest = composeDigest([anItem(economy)], topics, 30, [
      aFilledFixedItem({ text: [{ text: '45' }], label: 'НБУ', link: 'https://bank.gov.ua' })
    ])
    if (digest === undefined) {
      throw new Error('the fixture makes a digest')
    }
    const rendered = renderPost(digest, { ...dated, item: { ...dated.item, text } }, times)
    const [first] = rendered.blocks.flatMap((block) => (block.kind === PostBlockKind.Quote ? block.lines : []))

    expect(first).toBe(expected)
  })
})

describe('renderPost in the time zone of the bot', () => {
  const NEW_YORK = 'America/New_York'
  const span: PostTemplate = {
    header: { text: 'Головне за {date}', style: 'bold' },
    subheader: { text: '{weekday} · з {since} до {until}', style: 'plain' },
    topic: { text: '{name}', style: 'bold' },
    topicPart: { text: '{name}', style: 'italic' },
    item: { text: '{title} ({time})', style: 'plain' }
  }
  const news = { id: 'one', title: 'Новина', source: 'А', link: 'https://a.ua/1' }
  const headerOf = (timeZone: string, at: string, from: string, publishedAt: string): string[] => {
    const rendered = renderPost(digestOf({ ...news, publishedAt: new Date(publishedAt) }), span, {
      at: new Date(at),
      window: { from: new Date(from), to: new Date(at) },
      timeZone,
      language: 'uk'
    })
    return [...(rendered.blocks[0]?.lines ?? []), ...(rendered.blocks[1]?.lines ?? [])]
  }

  it('writes the day, the weekday and the times of a bot in New York, a day behind Kyiv', () => {
    // 03:30 UTC on Wednesday the 2nd is 05:30 in Kyiv but 22:30 on Tuesday the 1st in New York
    const at = '2026-12-02T03:30:00Z'
    const from = '2026-12-01T22:00:00Z'
    const published = '2026-12-02T01:05:00Z'

    expect(headerOf(NEW_YORK, at, from, published)).toEqual([
      '<b>Головне за 1 грудня</b>',
      'Вівторок · з 17:00 до 22:30',
      'Новина (20:05)'
    ])
    expect(headerOf('Europe/Kyiv', at, from, published)).toEqual([
      '<b>Головне за 2 грудня</b>',
      'Середа · з 00:00 до 05:30',
      'Новина (03:05)'
    ])
  })

  it('dates the ends of a window that starts on the day before in New York, not in Kyiv', () => {
    // 04:30 UTC on the 2nd is 23:30 on the 1st in New York, and its window starts at 23:00 on the 30th, so both ends are dated
    expect(headerOf(NEW_YORK, '2026-12-02T04:30:00Z', '2026-12-01T04:00:00Z', '2026-12-02T01:00:00Z')[1]).toBe(
      'Вівторок · з 23:00 30 листопада до 23:30 1 грудня'
    )
  })

  it('keeps the offset of New York over the change to summer time', () => {
    // 02:00 on Sunday the 14th of March 2027 became 03:00: 06:30 UTC is 01:30 before the change, 07:30 UTC is 03:30 after it
    expect(headerOf(NEW_YORK, '2027-03-14T07:30:00Z', '2027-03-14T06:30:00Z', '2027-03-14T06:30:00Z')).toEqual([
      '<b>Головне за 14 березня</b>',
      'Неділя · з 01:30 до 03:30',
      'Новина (01:30)'
    ])
  })

  it('keeps the offset of New York over the change back from summer time', () => {
    // 02:00 on Sunday the 1st of November 2026 became 01:00 again: 05:30 UTC is 01:30 before the change, 06:30 UTC is 01:30 after it
    expect(headerOf(NEW_YORK, '2026-11-01T06:30:00Z', '2026-11-01T05:30:00Z', '2026-11-01T07:15:00Z')).toEqual([
      '<b>Головне за 1 листопада</b>',
      'Неділя · з 01:30 до 01:30',
      'Новина (02:15)'
    ])
  })
})

describe('renderPost in the language of the bot (I-48)', () => {
  const dated: PostTemplate = {
    header: { text: 'News of {date}', style: 'bold' },
    subheader: { text: '{weekday} · from {since} to {until}', style: 'plain' },
    topic: { text: '{name}', style: 'bold' },
    topicPart: { text: '{name}', style: 'italic' },
    item: { text: '{title} ({time})', style: 'plain' }
  }
  const news = {
    id: 'one',
    title: 'News',
    source: 'A',
    link: 'https://a.ua/1',
    publishedAt: new Date('2026-12-02T01:05:00Z')
  }
  const headerIn = (language: PostLanguage): readonly string[] =>
    renderPost(digestOf(news), dated, {
      at: new Date('2026-12-02T04:30:00Z'),
      window: { from: new Date('2026-12-01T04:00:00Z'), to: new Date('2026-12-02T04:30:00Z') },
      timeZone: 'Europe/Kyiv',
      language
    }).blocks[0]?.lines ?? []

  it('writes the date, the weekday and the ends of the window in English, the times in 24 hours', () => {
    expect(headerIn('en')).toEqual([
      '<b>News of 2 December</b>',
      'Wednesday · from 06:00 1 December to 06:30 2 December'
    ])
  })

  it('writes them in Ukrainian for a Ukrainian bot', () => {
    expect(headerIn('uk')).toEqual(['<b>News of 2 грудня</b>', 'Середа · from 06:00 1 грудня to 06:30 2 грудня'])
  })

  it.each([
    ['fr', '<b>News of 2 décembre</b>', 'Mercredi · from 06:00 1 décembre to 06:30 2 décembre'],
    ['de', '<b>News of 2. Dezember</b>', 'Mittwoch · from 06:00 1. Dezember to 06:30 2. Dezember'],
    ['pl', '<b>News of 2 grudnia</b>', 'Środa · from 06:00 1 grudnia to 06:30 2 grudnia']
  ] as const)(
    'writes them in %s: the month and the weekday in its words, the weekday with a capital (task 26.6)',
    (language, header, line) => {
      expect(headerIn(language)).toEqual([header, line])
    }
  )

  it.each([
    ['fr', '2026-12-26T10:30:00Z', 'Samedi', '26 décembre'],
    ['de', '2026-12-26T10:30:00Z', 'Samstag', '26. Dezember'],
    ['pl', '2026-12-26T10:30:00Z', 'Sobota', '26 grudnia'],
    ['fr', '2027-01-03T10:30:00Z', 'Dimanche', '3 janvier'],
    ['de', '2027-01-03T10:30:00Z', 'Sonntag', '3. Januar'],
    ['pl', '2027-01-03T10:30:00Z', 'Niedziela', '3 stycznia']
  ] as const)('names the weekday and the date of the post in %s at %s', (language, at, weekday, date) => {
    const post = renderPost(digestOf(news), dated, {
      at: new Date(at),
      window: { from: new Date('2026-12-25T04:00:00Z'), to: new Date(at) },
      timeZone: 'Europe/Kyiv',
      language
    })
    expect(post.blocks[0]?.lines[0]).toBe(`<b>News of ${date}</b>`)
    expect(post.blocks[0]?.lines[1]?.startsWith(`${weekday} · `)).toBe(true)
  })

  it('writes them in Russian for a Russian bot (I-92)', () => {
    expect(headerIn('ru')).toEqual(['<b>News of 2 декабря</b>', 'Среда · from 06:00 1 декабря to 06:30 2 декабря'])
  })
})
