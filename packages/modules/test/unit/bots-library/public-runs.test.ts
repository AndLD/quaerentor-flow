import { ownerConfiguration } from '../../support/owner-configuration.js'
import { BotsLibrary } from '../../../src/bots-library/application/bots-library.js'
import type { BotsLibraryStore, StoredPublicBot } from '../../../src/bots-library/application/bots-library-store.js'
import {
  type LibraryRuns,
  PUBLIC_RUN_COUNT,
  publicRunOf,
  type StoredPublicRun
} from '../../../src/bots-library/application/library-runs.js'
import { channelWords, publicLink, publicPostText } from '../../../src/bots-library/application/public-post.js'
import { PROFILE_SAVE } from '../../../src/bots-library/application/bots-library-store.js'
import { NEVER_REVIEWED, RecordingAdminNotices } from '../../support/review.js'

const BOT = '00000000-0000-4000-8000-0000000000b1'
const OWNER = '00000000-0000-4000-8000-00000000000a'
const at = new Date('2026-12-24T10:00:00Z')

describe('the post of a run that the public reads (task 25.4)', () => {
  describe('a text of a post', () => {
    it('keeps the formatting and a link to an article, and the words as they are', () => {
      const html =
        '<b>Prices</b>\n<blockquote expandable>Oil: <a href="https://news.example/oil?id=7">Rises &amp; falls</a></blockquote>'

      expect(publicPostText(html, [])).toBe(html)
    })

    it('leaves out a tag that a page does not show, with its attributes, and closes what it opens', () => {
      expect(publicPostText('<b>one <script src="x">two</script> <i>three', [])).toBe('<b>one two <i>three</i></b>')
      expect(publicPostText('a <img src=x onerror=1> b', [])).toBe('a  b')
      expect(publicPostText('1 < 2', [])).toBe('1 &lt; 2')
    })

    it('cuts a link of Telegram to its text, and any link that is not a web page', () => {
      for (const href of [
        'https://t.me/mychannel/12',
        'https://mychannel.t.me/5',
        'https://telegram.me/mychannel',
        'tg://resolve?domain=mychannel',
        'javascript:alert(1)',
        'ftp://files.example/x',
        '/relative'
      ]) {
        expect(publicPostText(`<a href="${href}">read</a>`, [])).toBe('read')
      }
    })

    it('keeps an article address without its user information, and drops one that holds a key or the channel', () => {
      expect(publicPostText('<a href="https://ann:pw@news.example/a?id=1#top">x</a>', [])).toBe(
        '<a href="https://news.example/a?id=1#top">x</a>'
      )
      expect(publicPostText('<a href="https://news.example/a?token=SECRET">x</a>', [])).toBe('x')
      expect(publicPostText('<a href="https://news.example/a?key=SECRET&amp;id=1">x</a>', [])).toBe('x')
      expect(publicPostText('<a href="https://news.example/mychannel1/a">x</a>', ['mychannel1'])).toBe('x')
    })

    it('drops a link whose query names a secret or a signature, whatever the prefix, and keeps one that only looks like it', () => {
      for (const query of [
        'access_token=1',
        'auth_token=1',
        'client_secret=1',
        'X-Amz-Signature=1',
        'apikey=1',
        'key=1'
      ]) {
        expect(publicPostText(`<a href="https://news.example/a?${query}">x</a>`, [])).toBe('x')
      }
      for (const query of ['keyword=1', 'author=ann', 'design=1', 'passenger=2']) {
        expect(publicPostText(`<a href="https://news.example/a?${query}">x</a>`, [])).not.toBe('x')
      }
    })

    it('drops a link to Telegram in any dress: a dot after the host, the web client, the mirror, or one carried in a query', () => {
      for (const href of [
        'https://t.me./chan',
        'https://web.telegram.org/k/#@chan',
        'https://telesco.pe/chan',
        'https://x.example/?u=https%3A%2F%2Ft.me%2F%2Binvite'
      ]) {
        expect(publicPostText(`<a href="${href}">x</a>`, [])).toBe('x')
      }
    })

    it('cleans a handle, an email, a key and the address in the words, and the name of the channel where it stands', () => {
      const text = publicPostText(
        'Follow @mychannel, ann@example.com, https://t.me/x?start=KEY sk-proj-abcdefghijklmnop1234 and Zeta_News_7 or -1001234567890',
        channelWords(['@zeta_news_7', '-1001234567890'])
      )

      expect(text).toBe('Follow [handle], [email], t.me [redacted] and [hidden] or [hidden]')
    })

    it('cleans the text of a link as the rest of the words', () => {
      expect(publicPostText('<a href="https://news.example/a">see @mychannel here</a>', [])).toBe(
        '<a href="https://news.example/a">see [handle] here</a>'
      )
    })

    it('reads what is not well formed without leaking: a stray tag, an a with no address, a closing with nothing open, a bad percent-encoding', () => {
      expect(publicPostText('a <b b </i> c', [])).toBe('a &lt;b b  c')
      expect(publicPostText('<a>no address</a> <a href="%E0%A4%A">bad</a>', [])).toBe('no address bad')
      expect(publicPostText('</i>x<blockquote>q</blockquote>', [])).toBe('x<blockquote>q</blockquote>')
      expect(publicPostText('<a href="https://news.example/%E0%A4%A">z</a>', [])).toBe(
        '<a href="https://news.example/%E0%A4%A">z</a>'
      )
      expect(publicPostText('<a href="">e</a>', [])).toBe('e')
    })

    it('leaves out what is in angle brackets but is no tag: a comment, a number', () => {
      expect(publicPostText('a<!-- c -->b<1>c', [])).toBe('abc')
    })

    it('escapes what the text holds so that nothing of it reads as a tag', () => {
      expect(publicPostText('a &lt;script&gt; &amp; &quot;b&quot;', [])).toBe('a &lt;script&gt; &amp; "b"')
    })
  })

  describe('the words that name a channel', () => {
    it('are the name as written, the bare name of a long or numbered one, and an id; never a short plain word', () => {
      expect(channelWords(['@news', '@kyivnewsdaily', '@zeta_7', '-1001234567890', 'ab']).sort()).toEqual(
        ['-1001234567890', '1234567890', '@kyivnewsdaily', '@news', '@zeta_7', 'kyivnewsdaily', 'zeta_7'].sort()
      )
    })

    it('are the chat of a forum without its topic, and an id with and without its -100', () => {
      expect(channelWords(['@group_7/15', '-1001234567890/42'])).toEqual(
        expect.arrayContaining(['@group_7', 'group_7', '-1001234567890', '1234567890'])
      )
      expect(publicPostText('see group_7 and 1234567890', channelWords(['@group_7/15', '-1001234567890/42']))).toBe(
        'see [hidden] and [hidden]'
      )
    })

    it('are not the words of a link to a plain site', () => {
      expect(publicLink('https://www.bbc.co.uk/news/world', channelWords(['@news']))).toBe(
        'https://www.bbc.co.uk/news/world'
      )
    })
  })

  describe('a run', () => {
    const run = (change: Partial<StoredPublicRun> = {}): StoredPublicRun => ({
      startedAt: new Date('2026-12-23T08:30:15Z'),
      found: 12,
      taken: 5,
      messages: ['<b>Hello</b>'],
      channels: ['@mychannel_9'],
      ...change
    })

    it('shows its day, its counts and its post, and nothing of its channels', () => {
      expect(publicRunOf(run(), ['@current_channel'])).toEqual({
        day: '2026-12-23T00:00:00.000Z',
        found: 12,
        taken: 5,
        post: ['<b>Hello</b>']
      })
    })

    it('marks every place of the stored run that it shows, and the channels are not one of them', () => {
      const stored = run({
        messages: ['MARK-messages-0 in @MARK_channels_0', 'MARK-messages-1'],
        channels: ['@MARK_channels_0', '-1009999999999']
      })
      const shown = JSON.stringify(publicRunOf(stored, ['@MARK_configured']))

      expect(shown).toContain('MARK-messages-0')
      expect(shown).toContain('MARK-messages-1')
      expect(shown).not.toMatch(/MARK_channels|MARK_configured|1009999999999/)
    })

    it('shows no message that the cleaning left empty', () => {
      expect(publicRunOf(run({ messages: ['<script>x</script>', '', 'kept'] }), []).post).toEqual(['x', 'kept'])
    })
  })
})

describe('the runs of a public bot (task 25.4)', () => {
  const stored: StoredPublicBot = {
    id: BOT,
    name: 'News',
    configuration: ownerConfiguration,
    profile: {
      published: true,
      publishedAt: at,
      anonymous: false,
      description: '',
      imageKey: null,
      coverImageKey: null,
      coverColor: null,
      blockedReason: null,
      blocked: false,
      promoted: false,
      review: 'none',
      reviewReason: null
    },
    author: { name: 'Ann', avatarKey: null }
  }
  const libraryOf = (bot: StoredPublicBot | null, runs: Partial<LibraryRuns> = {}): BotsLibrary => {
    const store: BotsLibraryStore = {
      profileOf: () => Promise.resolve(null),
      saveProfile: () => Promise.resolve(PROFILE_SAVE.Missing),
      publicBot: () => Promise.resolve(bot),
      previewBot: (userId) => Promise.resolve(userId === OWNER ? bot : null),
      publicTagKeys: () => Promise.resolve([])
    }
    return new BotsLibrary(
      store,
      { of: () => Promise.resolve(new Map()) },
      { of: () => Promise.resolve([]) },
      { now: () => at },
      { available: true, remove: () => Promise.resolve(true) },
      {
        lastRunOf: () => Promise.resolve(new Map()),
        publishedRuns: () => Promise.resolve([]),
        ...runs
      },
      NEVER_REVIEWED,
      new RecordingAdminNotices()
    )
  }

  it('asks for the newest few, cleans each, and cleans of the channels the bot posts to now', async () => {
    const asked: number[] = []
    const channel = ownerConfiguration.destinations[0]?.channel ?? ''
    const library = libraryOf(stored, {
      publishedRuns: (_bot, limit) => {
        asked.push(limit)
        return Promise.resolve([{ startedAt: at, found: 3, taken: 2, messages: [`Join ${channel} now`], channels: [] }])
      }
    })

    const runs = await library.publicRuns(BOT)

    expect(asked).toEqual([PUBLIC_RUN_COUNT])
    expect(runs?.runs).toHaveLength(1)
    expect(JSON.stringify(runs)).not.toContain(channel.replace(/^@/, ''))
  })

  it('tells nothing of the runs of a bot that is not public, or whose id is not an id, or whose settings cannot be read', async () => {
    const unreadable = libraryOf({ ...stored, configuration: { unknown: true } })

    expect(await libraryOf(null).publicRuns(BOT)).toBeNull()
    expect(await libraryOf(stored).publicRuns('x')).toBeNull()
    expect(await unreadable.publicRuns(BOT)).toBeNull()
  })

  it('gives the owner the same runs of their bot for its preview, and no one else', async () => {
    const library = libraryOf(stored, {
      publishedRuns: () =>
        Promise.resolve([{ startedAt: at, found: 1, taken: 1, messages: ['<b>x</b>'], channels: [] }])
    })

    expect((await library.previewRuns(OWNER, BOT))?.runs).toEqual([
      { day: '2026-12-24T00:00:00.000Z', found: 1, taken: 1, post: ['<b>x</b>'] }
    ])
    expect(await library.previewRuns('00000000-0000-4000-8000-00000000000b', BOT)).toBeNull()
    expect(await library.previewRuns(OWNER, 'x')).toBeNull()
    expect(await libraryOf({ ...stored, configuration: { unknown: 1 } }).previewRuns(OWNER, BOT)).toBeNull()
  })

  it('tells the day of the last run in the public view of the bot', async () => {
    const library = libraryOf(stored, {
      lastRunOf: () => Promise.resolve(new Map([[BOT, new Date('2026-12-23T23:59:00Z')]]))
    })

    expect((await library.publicBot(BOT))?.lastRunAt).toBe('2026-12-23T00:00:00.000Z')
    expect((await libraryOf(stored).publicBot(BOT))?.lastRunAt).toBeNull()
  })
})
