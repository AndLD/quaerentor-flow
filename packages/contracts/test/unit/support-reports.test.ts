import {
  createReportMessageSchema,
  createReportSchema,
  looksLikeSecret,
  REPORT_KIND,
  REPORT_RULES,
  REPORT_TEXT_MAX
} from '../../src/index.js'

const context = { page: '/app/bots/x', browser: 'Firefox on Linux', botId: null, runId: null }

describe('the text that looks like a key or a token (task 18.2)', () => {
  it.each([
    ['a key of Google', 'my key AIzaSyA1234567890abcdefghijklmnopqrstuv is refused'],
    ['a key with the mark sk-', 'sk-proj-abcdefghijklmnopqrstuvwxyz0123456789'],
    ['the token of a Telegram bot', 'the bot 123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw9 does not answer'],
    ['a key of AWS', 'AKIAIOSFODNN7EXAMPLE'],
    ['a token of GitHub', 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'],
    ['a token of a session', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r'],
    ['a private key', '-----BEGIN RSA PRIVATE KEY-----\nMIIE'],
    ['a header of authorization', 'Authorization: Bearer abcdefghijklmnopqrstuvwxyz012345'],
    ['a long word of letters and digits with no mark', 'the key is 9fQ2xLmZ7pRt4KsVw8YbN3cHd6JgAe5U'],
    [
      'the token of a bot in the address of its API',
      'https://api.telegram.org/bot123456789:AAHk3-x9Qw-abc-def-ghi/getMe'
    ],
    ['a key of Tavily', 'tvly-abcdefghijklmnopqrstuvwxyz'],
    ['the password in the address of a database', 'postgresql://user:hunter2@db.example.com/app'],
    ['a hash of 32 hexadecimal digits', 'the file d41d8cd98f00b204e9800998ecf8427e']
  ])('takes %s for one', (_name, text) => {
    expect(looksLikeSecret(text)).toBe(true)
  })

  it.each([
    ['a plain sentence', 'The bot found nothing for three days, and I do not know why.'],
    ['an id of a run with its hyphens', 'Run 9d4e3c2a-1b0f-4e8d-9a7c-5f6e7d8c9b0a failed'],
    ['a long word of letters only', 'Pneumonoultramicroscopicsilicovolcanoconiosis is the longest'],
    ['a long word of letters and digits of few kinds', 'a1'.repeat(20)],
    ['a long number', 'The order 123456789012345678901234567890123 is not there'],
    ['a long link of an article', 'https://news.google.com/articles/CBMiWkFVX3lxTE1fQ1pPcW5iSGxWdjN4TlRUYk9wZGhvRXR6'],
    ['an address of a page', 'https://example.com/news/the-article-about-bikes-2026'],
    ['text in Ukrainian', 'Бот не знаходить новин про велосипеди вже третій день поспіль']
  ])('takes %s for none', (_name, text) => {
    expect(looksLikeSecret(text)).toBe(false)
  })
})

describe('the bodies of a report and of a message (task 18.2)', () => {
  it('takes a report with its text trimmed, up to three pictures, and a context of a path', () => {
    const parsed = createReportSchema.parse({
      kind: REPORT_KIND.Problem,
      text: '  The run fails  ',
      pictures: ['/9j/AAAA'],
      context
    })
    expect(parsed.text).toBe('The run fails')
  })

  it.each([
    ['no text', { text: '   ' }],
    ['a text that is too long', { text: 'x'.repeat(REPORT_TEXT_MAX + 1) }],
    ['four pictures', { pictures: Array.from({ length: REPORT_RULES.picturesPerMessage + 1 }, () => '/9j/AAAA') }],
    ['a picture that is no base64', { pictures: ['data:image/jpeg;base64,/9j'] }],
    ['an unknown kind', { kind: 'complaint' }],
    ['a page with a query, which may hold a token', { context: { ...context, page: '/app/keys?token=abc' } }],
    ['a page that is a whole address', { context: { ...context, page: 'https://example.com/app' } }],
    ['a field of its own', { userId: '00000000-0000-4000-8000-000000000001' }]
  ])('refuses a report with %s', (_name, change) => {
    const body = { kind: REPORT_KIND.Idea, text: 'An idea', pictures: [], context, ...change }
    expect(createReportSchema.safeParse(body).success).toBe(false)
  })

  it('takes a message with a text and pictures, and refuses one with neither a text nor the right fields', () => {
    expect(createReportMessageSchema.safeParse({ text: 'More', pictures: [] }).success).toBe(true)
    expect(createReportMessageSchema.safeParse({ text: '', pictures: [] }).success).toBe(false)
    expect(createReportMessageSchema.safeParse({ text: 'More', pictures: [], status: 'resolved' }).success).toBe(false)
  })
})
