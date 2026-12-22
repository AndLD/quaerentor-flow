import { PostBlockKind } from '@quaerentor/kernel'
import { reviewedPost } from '../../../src/publishing/domain/reviewed-post.js'
import { telegramHtmlRefusal } from '../../../src/publishing/domain/telegram-html.js'
import { escapeHtml } from '../../../src/writing/index.js'

const lines = (...texts: string[]) => ({ kind: PostBlockKind.Lines, lines: texts }) as const
const quote = (heading: string, ...texts: string[]) => ({ kind: PostBlockKind.Quote, heading, lines: texts }) as const

describe('the text a user may leave of a waiting post', () => {
  const original = [
    lines('<b>Новини</b>'),
    quote('<b>Економіка</b>', 'Перша <a href="https://example.com/a?x=1&amp;y=2">стаття</a>')
  ]

  it('sends what the service built as it is, even a tag that the user could not write', () => {
    expect(reviewedPost([lines('<pre>x</pre>')], [lines('<pre>x</pre>')])).toEqual({
      blocks: [lines('<pre>x</pre>')],
      edited: false
    })
  })

  it('takes a quote as unchanged whatever the order of the keys that the store gives it back in', () => {
    const stored = { lines: ['Перша'], kind: PostBlockKind.Quote, heading: '<b>Економія</b>' } as const
    expect(reviewedPost([stored], [quote('<b>Економія</b>', 'Перша')])).toMatchObject({ edited: false })
  })

  it('refuses a break in a heading and the separators that make one', () => {
    for (const text of ['A\nB', 'A\u2028B', 'A\u2029B', 'A\u0085B']) {
      expect(reviewedPost(original, [lines('x'), quote(text, 'y')])).toEqual({
        refused: 'a line of the post holds a line break'
      })
      expect(reviewedPost(original, [lines(text), quote('x', 'y')])).toEqual({
        refused: 'a line of the post holds a line break'
      })
    }
  })

  it('takes changed lines, added lines and lines taken out, and says it was edited', () => {
    const edited = [lines('<b>Новини дня</b>', 'Вступ'), quote('<b>Економіка</b>', 'Інша')]
    expect(reviewedPost(original, edited)).toEqual({ blocks: edited, edited: true })
  })

  it('drops a block left with no text, and refuses a post left with none', () => {
    expect(reviewedPost(original, [lines('<b>Новини</b>'), quote('<b>Економіка</b>')])).toEqual({
      blocks: [lines('<b>Новини</b>')],
      edited: true
    })
    expect(reviewedPost(original, [lines(' '), quote('<b>Економіка</b>')])).toEqual({
      refused: 'the post has no text'
    })
  })

  it('refuses other blocks than the post was built with', () => {
    const refused = { refused: 'the blocks of the post are not the ones it was built with' }
    expect(reviewedPost(original, [lines('x')])).toEqual(refused)
    expect(reviewedPost(original, [quote('x'), quote('y')])).toEqual(refused)
  })

  it('refuses a line over the limits of a message', () => {
    expect(reviewedPost(original, [lines('я'.repeat(5000)), quote('<b>Економіка</b>', 'x')])).toMatchObject({
      refused: expect.stringContaining('a line of the post has 5000 characters') as unknown
    })
  })

  it('refuses a line break inside a line, which would make the preview and the message differ', () => {
    expect(reviewedPost(original, [lines('a\nb'), quote('x', 'y')])).toEqual({
      refused: 'a line of the post holds a line break'
    })
  })
})

describe('Telegram’s HTML that a post may hold', () => {
  const ok = (html: string, quoteAllowed = true): void => {
    expect(telegramHtmlRefusal(html, { quote: quoteAllowed })).toBeUndefined()
  }
  const refused = (html: string, quoteAllowed = true): void => {
    expect(telegramHtmlRefusal(html, { quote: quoteAllowed })).toEqual(expect.any(String))
  }

  it('accepts the formatting the templates write, nested, and the escaped characters', () => {
    ok('plain text')
    ok('<b>bold <i>and italic</i></b> <u>under</u> <s>strike</s> <tg-spoiler>secret</tg-spoiler> <code>1,5 %</code>')
    ok('<a href="https://example.com/a?x=1&amp;y=2">link</a> and <a href="tg://user?id=1">a user</a>')
    ok('<a href="tg://resolve?domain=news">a channel</a>')
    ok('a &lt; b &amp;&amp; c &gt; d &quot;e&quot;')
    ok('<blockquote>one line in a quote</blockquote>')
    ok('<blockquote expandable>collapsed</blockquote>')
  })

  it('accepts what the renderer writes of a text with a number, a date, a link and an emphasis', () => {
    ok(`<b>${escapeHtml('Ціна <5 & "ok"')}</b> <code>15,5</code> <u>12 грудня</u>`)
  })

  it('refuses a tag that the network does not read as the preview showed it', () => {
    for (const html of [
      '<script>x</script>',
      '<img src="x">',
      '<span class="tg-spoiler">x</span>',
      '<pre>x</pre>',
      '<b onclick="x">x</b>',
      '<b >x</b ><i/>',
      '<a href="https://example.com" target="_blank">x</a>',
      "<a href='https://example.com'>x</a>",
      '<a>x</a>',
      '<code><b>x</b></code>',
      '<a href="https://a.example"><a href="https://b.example">x</a></a>'
    ])
      refused(html)
  })

  it('refuses a link to anything but a web page or a Telegram address', () => {
    for (const href of [
      'javascript:alert(1)',
      'data:text/html,x',
      'file:///etc/passwd',
      'ftp://example.com',
      '//example.com',
      'HTTPS://ok'
    ])
      expect(telegramHtmlRefusal(`<a href="${href}">x</a>`, { quote: true })).toEqual(
        href === 'HTTPS://ok' ? undefined : expect.any(String)
      )
  })

  it('refuses a character that is not escaped and an entity the network reads differently', () => {
    for (const html of ['a < b', 'a > b', 'a & b', '&nbsp;', '&#60;script&#62;', '&amp', '<b>x</b']) refused(html)
  })

  it('refuses tags that do not close in order or at all', () => {
    for (const html of ['<b>x', '<b><i>x</b></i>', 'x</b>', '<b>x</i>']) refused(html)
  })

  it('keeps a quote of its own out of a topic’s lines and out of other formatting', () => {
    refused('<blockquote>x</blockquote>', false)
    refused('<b><blockquote>x</blockquote></b>')
    refused('<blockquote><blockquote>x</blockquote></blockquote>')
    refused('<blockquote style="x">x</blockquote>')
  })
})
