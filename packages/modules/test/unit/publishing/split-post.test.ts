import { DomainRuleViolation, type PostBlock, PostBlockKind } from '@quaerentor/kernel'
import {
  blockText,
  ENTITY_FORMATTING_BYTES,
  entityCount,
  formattingSize,
  QUOTE_CLOSE,
  QUOTE_OPEN,
  splitPost,
  TELEGRAM_ENTITY_LIMIT,
  TELEGRAM_FORMATTING_LIMIT,
  TELEGRAM_MESSAGE_LIMIT,
  visibleLength
} from '../../../src/publishing/domain/split-post.js'
import { messagesOf } from '../../../src/publishing/domain/delivery.js'

describe('visibleLength', () => {
  it('does not count tags and counts an entity as one character', () => {
    expect(visibleLength('<b>A &amp; B</b> <a href="https://example.com/x?a=1&amp;b=2">&lt;go&gt;</a>')).toBe(10)
  })

  it('counts a character outside the basic plane once', () => {
    expect(visibleLength('😀а')).toBe(2)
  })

  it('keeps an unknown entity as its own text', () => {
    expect(visibleLength('&nbsp;')).toBe(6)
  })
})

describe('entityCount', () => {
  it('counts a pair of tags as one entity, a link, a code and a quote included', () => {
    expect(entityCount('plain text &amp; more')).toBe(0)
    expect(entityCount('<b>A</b> <a href="https://example.com/?a=1&amp;b=2">B</a> <code>3</code>')).toBe(3)
    expect(entityCount(`${QUOTE_OPEN}<a href="https://example.com">x</a>${QUOTE_CLOSE}`)).toBe(2)
  })

  it('counts the pieces Telegram cuts a bold, italic, underline, strikethrough or spoiler into where another entity starts or ends in it', () => {
    // The bold is cut where the underline starts and where it ends: three pieces of bold and the underline
    expect(entityCount('<b>a <u>b</u> c</b>')).toBe(4)
    expect(entityCount('<tg-spoiler>a <a href="https://example.com">b</a></tg-spoiler>')).toBe(4)
    expect(entityCount('<span class="tg-spoiler">a <i>b</i></span>')).toBe(4)
    // A link and a quote are not cut
    expect(entityCount('<a href="https://example.com"><code>1</code> <u>2</u></a>')).toBe(3)
  })
})

describe('formattingSize (I-13)', () => {
  it('counts nothing for a text without tags', () => {
    expect(formattingSize('plain text &amp; more')).toBe(0)
  })

  it('counts each entity and the address of a link in bytes, its HTML entities decoded', () => {
    // https://example.com/?a=1&b=2: 28 bytes
    expect(formattingSize('<a href="https://example.com/?a=1&amp;b=2">x</a>')).toBe(28 + ENTITY_FORMATTING_BYTES)
    expect(formattingSize('<b>A</b> <code>1</code>')).toBe(2 * ENTITY_FORMATTING_BYTES)
  })

  it('counts a non-ASCII character of an address in its UTF-8 bytes', () => {
    // https://приклад.укр/новини: 8 + 14 + 1 + 6 + 1 + 12 bytes
    expect(formattingSize('<a href="https://приклад.укр/новини">Джерело</a>')).toBe(42 + ENTITY_FORMATTING_BYTES)
  })

  it('counts the entities of a quote and of the pieces Telegram cuts a bold into, as entityCount does', () => {
    const html = `${QUOTE_OPEN}<b>a <a href="https://e.com">b</a></b>${QUOTE_CLOSE}`
    expect(formattingSize(html)).toBe(13 + ENTITY_FORMATTING_BYTES * entityCount(html))
  })
})

describe('splitPost', () => {
  const line = (size: number, mark = 'x'): string => mark.repeat(size)
  const lines = (...text: string[]): PostBlock => ({ kind: PostBlockKind.Lines, lines: text })
  const quote = (heading: string, ...text: string[]): PostBlock => ({ kind: PostBlockKind.Quote, heading, lines: text })
  const quoted = (text: string): string => `${QUOTE_OPEN}${text}${QUOTE_CLOSE}`

  it('makes one message of a post under the limit: each topic its heading and a collapsed quote, no empty line between two topics', () => {
    const blocks = [
      lines('header', 'under'),
      quote('<b>A</b>', 'one', 'two'),
      quote('<b>B</b>', 'three'),
      lines('#tag')
    ]
    expect(splitPost(blocks)).toEqual([
      `header\nunder\n\n<b>A</b>\n${quoted('one\ntwo')}\n<b>B</b>\n${quoted('three')}\n\n#tag`
    ])
  })

  it('joins the next topic to the rest of a topic continued in the next message with no empty line', () => {
    const blocks = [quote('<b>A</b>', 'aaaa', 'bbbb', 'cccc'), quote('B', 'dd'), lines('#t')]
    expect(splitPost(blocks, 14)).toEqual([
      `<b>A</b>\n${quoted('aaaa\nbbbb')}`,
      `${quoted('cccc')}\nB\n${quoted('dd')}\n\n#t`
    ])
  })

  it('keeps a post of exactly the limit in one message, the tags of the quote not counted', () => {
    const blocks = [lines(line(2000)), quote(line(1000), line(TELEGRAM_MESSAGE_LIMIT - 3003))]
    expect(splitPost(blocks)).toHaveLength(1)
    expect(visibleLength(splitPost(blocks)[0] ?? '')).toBe(TELEGRAM_MESSAGE_LIMIT)
  })

  it('ends a message after a whole topic when the next topic does not fit', () => {
    const first = quote('<b>A</b>', line(2000, 'a'))
    const second = quote('<b>B</b>', line(2100, 'b'))
    expect(splitPost([lines('header'), first, second])).toEqual([`header\n\n${blockText(first)}`, blockText(second)])
  })

  it('splits a topic over the limit between its items, closing the quote and opening it again, the heading only once', () => {
    const big = quote('<b>Big</b>', 'aaaa', 'bbbb', 'cccc')
    expect(splitPost([lines('hh'), big], 14)).toEqual(['hh', `<b>Big</b>\n${quoted('aaaa\nbbbb')}`, quoted('cccc')])
  })

  it('splits a block of lines over the limit between its lines', () => {
    expect(splitPost([lines('aaaa', 'bbbb')], 6)).toEqual(['aaaa', 'bbbb'])
    expect(splitPost([lines('aaaa', 'bb', 'cccc')], 7)).toEqual(['aaaa\nbb', 'cccc'])
  })

  it('counts the visible characters of a line, not its markup', () => {
    const marked = `<a href="https://example.com/${line(500)}">${line(10)}</a>`
    expect(splitPost([lines(marked, marked)], 21)).toEqual([`${marked}\n${marked}`])
    expect(splitPost([lines(marked, marked)], 20)).toEqual([marked, marked])
  })

  it('splits a long post into messages that each fit, with every quote closed in the message that opens it, and every item in order', () => {
    const items = Array.from({ length: 200 }, (_value, index) => `▪️ item ${String(index)} ${line(100)}`)
    const blocks = [
      lines('header'),
      quote('<b>One</b>', ...items.slice(0, 120)),
      quote('<b>Two</b>', ...items.slice(120))
    ]
    const messages = splitPost(blocks)
    expect(messages.length).toBeGreaterThan(4)
    for (const message of messages) {
      expect(visibleLength(message)).toBeLessThanOrEqual(TELEGRAM_MESSAGE_LIMIT)
      expect(message.split(QUOTE_OPEN).length).toBe(message.split(QUOTE_CLOSE).length)
    }
    const shown = messages.join('\n').replaceAll(QUOTE_OPEN, '').replaceAll(QUOTE_CLOSE, '').split('\n')
    expect(shown.filter((text) => text.startsWith('▪️'))).toEqual(items)
    expect(shown.filter((text) => text.startsWith('<b>'))).toEqual(['<b>One</b>', '<b>Two</b>'])
  })

  it('makes no message of a post with no text', () => {
    expect(splitPost([])).toEqual([])
    expect(splitPost([lines('', '')])).toEqual([])
  })

  it('refuses one line over the limit rather than cutting it', () => {
    expect(() => splitPost([lines('ok', line(TELEGRAM_MESSAGE_LIMIT + 1))])).toThrow(DomainRuleViolation)
    expect(() => splitPost([quote('<b>Heading</b>', line(TELEGRAM_MESSAGE_LIMIT - 3))])).toThrow(DomainRuleViolation)
  })

  describe('by the formatting entities of a message (I-12)', () => {
    const item = (index: number): string =>
      `▪️ Новина ${String(index)}: <code>${String(index * 10)}</code> тисяч до <u>${String(index)} грудня</u>, ще <code>5</code> · <a href="https://example.com/news/${String(index)}">Джерело</a>`

    it('ends a message after a whole topic when the next would take it over the entity limit, though the characters fit', () => {
      const first = quote('<b>A</b>', 'a <code>1</code>', 'b <code>2</code>')
      const second = quote('<b>B</b>', 'c <code>3</code>')
      expect(entityCount(blockText(first))).toBe(4)
      expect(splitPost([first, second], TELEGRAM_MESSAGE_LIMIT, 6)).toEqual([blockText(first), blockText(second)])
      expect(splitPost([first, second], TELEGRAM_MESSAGE_LIMIT, 7)).toEqual([
        `${blockText(first)}\n${blockText(second)}`
      ])
    })

    it('splits a topic over the entity limit between its items, the heading and the quote counted in each message', () => {
      const big = quote('<b>Big</b>', 'a <code>1</code>', 'b <code>2</code>', 'c <code>3</code>')
      expect(splitPost([big], TELEGRAM_MESSAGE_LIMIT, 4)).toEqual([
        `<b>Big</b>\n${quoted('a <code>1</code>\nb <code>2</code>')}`,
        quoted('c <code>3</code>')
      ])
    })

    it('splits a post of 30 items with links and highlights so that no message passes the entity limit or the length limit, every item in order', () => {
      const items = Array.from({ length: 30 }, (_value, index) => item(index + 1))
      const topics = Array.from({ length: 6 }, (_value, topic) =>
        quote(`<b>🔹 Тема ${String(topic)}</b> <i>· примітка</i>`, ...items.slice(topic * 5, topic * 5 + 5))
      )
      const blocks = [
        lines('<b>🇺🇦 ГОЛОВНЕ ЗА 5 ГРУДНЯ</b>', '<i>Субота · дайджест новин</i>'),
        lines('<blockquote><b>⚠️ Коротко:</b> <code>30</code> новин за <u>5 грудня</u></blockquote>'),
        ...topics,
        lines('<tg-spoiler>💬 Бережіть себе</tg-spoiler>', '#дайджест #Україна')
      ]
      const whole = blocks.map(blockText).join('\n\n')
      expect(visibleLength(whole)).toBeLessThan(TELEGRAM_MESSAGE_LIMIT)
      expect(entityCount(whole)).toBeGreaterThan(TELEGRAM_ENTITY_LIMIT)

      const messages = splitPost(blocks)
      expect(messages.length).toBeGreaterThan(1)
      for (const message of messages) {
        expect(entityCount(message)).toBeLessThanOrEqual(TELEGRAM_ENTITY_LIMIT)
        expect(visibleLength(message)).toBeLessThanOrEqual(TELEGRAM_MESSAGE_LIMIT)
        expect(message.split('<blockquote').length).toBe(message.split(QUOTE_CLOSE).length)
      }
      const shown = messages
        .join('\n')
        .split('\n')
        .map((text) => text.replaceAll(QUOTE_OPEN, '').replaceAll(QUOTE_CLOSE, ''))
      expect(shown.filter((text) => text.startsWith('▪️'))).toEqual(items)
    })

    it('splits a topic of 30 items alone over the entity limit, never inside an item', () => {
      const items = Array.from({ length: 30 }, (_value, index) => item(index + 1))
      const messages = splitPost([quote('<b>Одна тема</b>', ...items)])
      expect(messages.length).toBeGreaterThan(1)
      for (const message of messages) {
        expect(entityCount(message)).toBeLessThanOrEqual(TELEGRAM_ENTITY_LIMIT)
      }
      expect(messages.join('\n').replaceAll(QUOTE_OPEN, '').replaceAll(QUOTE_CLOSE, '').split('\n').slice(1)).toEqual(
        items
      )
    })

    it('refuses one line over the entity limit rather than cutting it', () => {
      const crowded = Array.from({ length: 4 }, (_value, index) => `<code>${String(index)}</code>`).join(' ')
      expect(() => splitPost([lines('ok', crowded)], TELEGRAM_MESSAGE_LIMIT, 3)).toThrow(DomainRuleViolation)
      expect(() => splitPost([quote('<b>H</b>', '<code>1</code>')], TELEGRAM_MESSAGE_LIMIT, 2)).toThrow(
        DomainRuleViolation
      )
    })
  })

  describe('by the formatting size of a message (I-13)', () => {
    const address = (index: number, length = 470): string => {
      const head = `https://news.google.com/rss/articles/${String(index)}-`
      return head + 'x'.repeat(length - head.length)
    }
    const item = (index: number): string => `▪️ Новина ${String(index)} · <a href="${address(index)}">Джерело</a>`

    it('ends a message after a whole topic when the next would take it over the formatting size, though the other limits fit', () => {
      const link = (index: number): string => `<a href="${address(index, 100)}">x</a>`
      const first = quote('<b>A</b>', link(1), link(2))
      const second = quote('<b>B</b>', link(3))
      // first: 2 addresses of 100 bytes and 4 entities; second: 1 address and 3 entities; together 300 bytes and 7 entities
      expect(formattingSize(blockText(first))).toBe(200 + 4 * ENTITY_FORMATTING_BYTES)
      expect(splitPost([first, second], TELEGRAM_MESSAGE_LIMIT, TELEGRAM_ENTITY_LIMIT, 439)).toEqual([
        blockText(first),
        blockText(second)
      ])
      expect(splitPost([first, second], TELEGRAM_MESSAGE_LIMIT, TELEGRAM_ENTITY_LIMIT, 440)).toEqual([
        `${blockText(first)}\n${blockText(second)}`
      ])
    })

    it('splits a topic over the formatting size between its items, the heading and the quote counted in each message', () => {
      const link = (index: number): string => `<a href="${address(index, 100)}">x</a>`
      const big = quote('<b>Big</b>', link(1), link(2), link(3))
      // The first message: heading 20, quote 20, two links 240; the next: quote 20 and the third link 120
      expect(splitPost([big], TELEGRAM_MESSAGE_LIMIT, TELEGRAM_ENTITY_LIMIT, 280)).toEqual([
        `<b>Big</b>\n${quoted(`${link(1)}\n${link(2)}`)}`,
        quoted(link(3))
      ])
    })

    it('splits a post of 30 links of 470 characters, under the other limits, so that no message passes the formatting size (the post ZK26BW)', () => {
      const items = Array.from({ length: 30 }, (_value, index) => item(index + 1))
      const blocks = [lines('<b>🇺🇦 ГОЛОВНЕ ЗА 5 ГРУДНЯ</b>'), quote('<b>🔹 Тема</b>', ...items), lines('#дайджест')]
      const whole = blocks.map(blockText).join('\n\n')
      expect(visibleLength(whole)).toBeLessThan(TELEGRAM_MESSAGE_LIMIT)
      expect(entityCount(whole)).toBeLessThan(TELEGRAM_ENTITY_LIMIT)
      expect(formattingSize(whole)).toBeGreaterThan(TELEGRAM_FORMATTING_LIMIT)

      const messages = splitPost(blocks)
      expect(messages.length).toBeGreaterThan(1)
      for (const message of messages) {
        expect(formattingSize(message)).toBeLessThanOrEqual(TELEGRAM_FORMATTING_LIMIT)
        expect(entityCount(message)).toBeLessThanOrEqual(TELEGRAM_ENTITY_LIMIT)
        expect(visibleLength(message)).toBeLessThanOrEqual(TELEGRAM_MESSAGE_LIMIT)
        expect(message.split('<blockquote').length).toBe(message.split(QUOTE_CLOSE).length)
      }
      const shown = messages
        .join('\n')
        .split('\n')
        .map((text) => text.replaceAll(QUOTE_OPEN, '').replaceAll(QUOTE_CLOSE, ''))
      expect(shown.filter((text) => text.startsWith('▪️'))).toEqual(items)
    })

    it('refuses one line over the formatting size rather than cutting it', () => {
      const long = `<a href="${address(1, TELEGRAM_FORMATTING_LIMIT)}">x</a>`
      expect(() => splitPost([lines('ok', long)])).toThrow(DomainRuleViolation)
      expect(() =>
        splitPost([quote('<b>H</b>', `<a href="${address(1, 100)}">x</a>`)], TELEGRAM_MESSAGE_LIMIT, 100, 159)
      ).toThrow(DomainRuleViolation)
    })
  })
})

describe('the messages of a post', () => {
  it('are its media first, then its text, and its text alone without media', () => {
    const blocks: PostBlock[] = [{ kind: PostBlockKind.Lines, lines: ['Новини'] }]

    expect(
      messagesOf(blocks, { kind: 'video', url: 'https://example.com/v.mp4' }).map((message) => message.kind)
    ).toEqual(['video', 'text'])
    expect(messagesOf(blocks)).toEqual([{ kind: 'text', body: 'Новини' }])
  })
})

describe('a post of 300 items, the most a bot lists (I-119)', () => {
  it('is split into messages that Telegram takes, with every item once and in order', () => {
    const lines = Array.from(
      { length: 300 },
      (_none, index) =>
        `• <a href="https://news.example.com/articles/${'x'.repeat(200)}/${String(index)}">Новина номер ${String(index)}</a>`
    )

    const messages = splitPost([{ kind: PostBlockKind.Quote, heading: '<b>Тема</b>', lines }])

    for (const message of messages) {
      expect(visibleLength(message)).toBeLessThanOrEqual(TELEGRAM_MESSAGE_LIMIT)
      expect(entityCount(message)).toBeLessThanOrEqual(TELEGRAM_ENTITY_LIMIT)
      expect(formattingSize(message)).toBeLessThanOrEqual(TELEGRAM_FORMATTING_LIMIT)
    }
    expect(messages.join('\n').match(/• <a [^>]*>[^<]*<\/a>/g)).toEqual(lines)
  })
})
