import { formatCopyReport, outputCleaner, parseCopyCommand } from '../../../src/migration/index.js'
import type { CopyReport } from '../../../src/migration/index.js'

const OWNER = '00000000-0000-4000-8000-0000000000aa'

describe('the command line of the copy', () => {
  it('is a dry run of the default name unless it says otherwise', () => {
    expect(parseCopyCommand(['--from', 'export', '--copy', 'values'])).toEqual({
      from: 'export',
      copyFile: 'values',
      botName: 'News digest (copy)',
      apply: false
    })
    expect(
      parseCopyCommand(['--from', 'e', '--copy', 'v', '--owner', OWNER.toUpperCase(), '--name', 'Test', '--apply'])
    ).toEqual({ from: 'e', copyFile: 'v', owner: OWNER, botName: 'Test', apply: true })
  })

  it.each([
    [['--from', 'e']],
    [['--copy', 'v']],
    [['--from', 'e', '--copy', 'v', '--owner', 'me']],
    [['--from', '--copy', 'v']]
  ])('refuses %j', (args) => {
    expect(() => parseCopyCommand(args)).toThrow()
  })

  it('does not repeat an argument it does not know, which may be a secret', () => {
    expect(() => parseCopyCommand(['123456789:AAsecretPastedByMistake'])).toThrow(/^An argument is unknown/)
    expect(() => parseCopyCommand(['123456789:AAsecretPastedByMistake'])).not.toThrow(/AAsecret/)
  })
})

describe('the cleaning of what the copy prints', () => {
  const token = '555555555:AAcopyBotTokenOfTheTest000000000000'
  const address = 'postgresql://news_owner:s3cretPass@ep-small-1.eu-central-1.aws.neon.tech/news?sslmode=require'
  const clean = outputCleaner([token, 'a-configured-key-value'], [address])

  it.each([
    ['a token', `the bot ${token} refused`, token],
    ['a configured key', 'key a-configured-key-value is wrong', 'a-configured-key-value'],
    ['a key of Gemini it was not told', `key AIza${'x'.repeat(35)}`, 'AIzax'],
    ['a key of Tavily it was not told', `key tvly-${'x'.repeat(30)}`, 'tvly-x'],
    ['the connection string', `cannot reach ${address}`, 's3cretPass'],
    ['another connection string', 'uri mongodb+srv://u:p@cluster0.example.net/db', 'cluster0'],
    ['the host of the store', "Can't reach database server at ep-small-1.eu-central-1.aws.neon.tech", 'neon.tech'],
    ['the password alone', 'password s3cretPass rejected', 's3cretPass'],
    ['an email', 'the account someone.name+x@mail.example.org exists', '@mail']
  ])('takes out %s', (_case, text, secret) => {
    expect(clean(text)).not.toContain(secret)
    expect(clean(text)).toContain('[redacted]')
  })

  it('keeps a channel’s public name and id', () => {
    expect(clean('"News" (@owner_channel, id -1001234567890)')).toBe('"News" (@owner_channel, id -1001234567890)')
  })
})

describe('the report of the copy', () => {
  const report: CopyReport = {
    migration: {
      applied: false,
      tables: [{ table: 'deliveries', planned: 0, present: 0, missing: 0, written: 0 }],
      left: [],
      notes: []
    },
    bot: { id: 5, username: 'copy_bot' },
    channel: { id: -1002, title: 'Test', username: null, group: false, forum: false },
    kept: [{ id: -1003, title: 'Real', username: 'owner_channel', group: false, forum: false }],
    tavily: true,
    present: false,
    warnings: []
  }

  it('names first the channel the copy gets and the channel that 0.1.0 keeps, and that nothing is written', () => {
    const text = formatCopyReport(report)

    expect(text).toContain('dry run: nothing is written')
    expect(text).toContain('The copy posts to:    "Test" (private, id -1002) with @copy_bot')
    expect(text).toContain('0.1.0 goes on alone:  "Real" (@owner_channel, id -1003)')
    expect(text).toContain('Deliveries of 0.1.0:  none')
    expect(text).toContain('with --apply')
  })

  it('says an applied copy, one that was there, a copy without Tavily and a warning', () => {
    const text = formatCopyReport({
      ...report,
      migration: { ...report.migration, applied: true },
      bot: { id: 5, username: null },
      channel: { id: -1002, title: null, username: null, group: false, forum: false },
      tavily: false,
      present: true,
      warnings: ['a warning']
    })

    expect(text).toContain('(applied)')
    expect(text).toContain('"no title" (private, id -1002) with @5')
    expect(text).toContain('no Tavily')
    expect(text).toContain('in the service already')
    expect(text).toContain('Warning: a warning')
    expect(text).not.toContain('with --apply')
  })
})
