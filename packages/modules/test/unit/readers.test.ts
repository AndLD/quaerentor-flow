import 'reflect-metadata'
import { jest } from '@jest/globals'
import { BOT_LANGUAGE } from '@quaerentor/contracts'
import { DescribeBot } from '../../src/service-bot/application/describe-bot.js'
import { PollUpdates } from '../../src/service-bot/application/poll-updates.js'
import { AnswerUpdates } from '../../src/service-bot/application/answer-updates.js'
import type { ChatRepository } from '../../src/service-bot/application/chat-repository.js'
import type { ReaderChats } from '../../src/service-bot/application/reader-chats.js'
import { incomingOf } from '../../src/service-bot/domain/incoming.js'
import {
  descriptionText,
  INVITATION_CODE_LENGTH,
  isInvitationCode,
  LINK_REFUSAL,
  READER_LANGUAGES,
  READER_VERDICT,
  ReaderChat,
  ReaderLinks,
  READER_LINKS,
  READER_RULE,
  READERS,
  ReaderRule,
  Readers,
  ReadersModule,
  readerLanguageOf,
  type Reader,
  type ReaderLanguage
} from '../../src/readers/index.js'
import { ARRIVAL, type ReaderRepository, type StoredLink } from '../../src/readers/application/reader-repository.js'
import { digestOfInvitation, newInvitationCode, siteAddressOf } from '../../src/readers/domain/invitation-code.js'
import { readerReplyText, type ReaderReply } from '../../src/readers/domain/replies.js'
import { SymmetricSecretCipher } from '../../src/secrets/index.js'

const log = { debug: () => undefined, info: () => undefined, warn: jest.fn(), error: () => undefined }
const now = new Date('2026-12-29T10:00:00Z')
const clock = { now: (): Date => now }
const cipher = new SymmetricSecretCipher(Buffer.alloc(32, 3).toString('base64url'))
const REPLIES: readonly ReaderReply[] = ['joined', 'ended', 'stopped', 'removed', 'contact']

describe('the code of an invitation', () => {
  it("is long, random and told from the one-time code of a user's own joining", () => {
    const codes = new Set(Array.from({ length: 50 }, newInvitationCode))
    expect(codes.size).toBe(50)
    for (const code of codes) {
      expect(code).toHaveLength(INVITATION_CODE_LENGTH)
      expect(isInvitationCode(code)).toBe(true)
    }
    // The one-time code has 16 bytes, 22 letters
    expect(isInvitationCode('a'.repeat(22))).toBe(false)
    expect(isInvitationCode(`${'a'.repeat(42)}!`)).toBe(false)
    expect(digestOfInvitation('a')).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe("what the service's bot says to a reader", () => {
  const places = { contact: 'help@flow.example', siteUrl: 'https://site.example' }

  it('has every reply in every language of the service, none naming a command to stop', () => {
    expect([...READER_LANGUAGES].sort()).toEqual(Object.values(BOT_LANGUAGE).sort())
    for (const language of READER_LANGUAGES) {
      for (const reply of REPLIES) {
        const text = readerReplyText(reply, language, places)
        expect(text.length).toBeGreaterThan(5)
        expect(text).not.toMatch(/\/stop/i)
        expect(text.split('\n').length).toBeLessThanOrEqual(2)
        expect(text).not.toContain('{contact}')
      }
      expect(readerReplyText('removed', language, places)).toContain('help@flow.example')
      expect(readerReplyText('contact', language, places)).toContain('help@flow.example')
      expect(readerReplyText('joined', language, places)).toContain(`https://site.example/${language}/privacy`)
    }
  })

  it('sends the reader to the one who invited them where no contact is set, and has no address where there is no site', () => {
    const bare = { contact: '', siteUrl: '' }
    for (const language of READER_LANGUAGES) {
      expect(readerReplyText('contact', language, bare)).not.toContain('@')
      expect(readerReplyText('removed', language, bare)).not.toContain('@')
      expect(readerReplyText('joined', language, bare)).not.toContain('http')
    }
    expect(readerReplyText('contact', 'en', bare)).toBe(
      'To change anything, write to the person who sent you the link.'
    )
  })

  it('writes the description of the bot in each language, within what Telegram keeps, with the policy', () => {
    for (const language of READER_LANGUAGES) {
      const text = descriptionText(language, 'https://site.example')
      expect(text.length).toBeLessThanOrEqual(512)
      expect(text).toContain(`https://site.example/${language}/privacy`)
      expect(descriptionText(language, '')).not.toContain('http')
    }
  })

  it('takes the language of a phone, else English', () => {
    expect(readerLanguageOf('ru-RU')).toBe('ru')
    expect(readerLanguageOf('PL')).toBe('pl')
    expect(readerLanguageOf('ja')).toBe('en')
    expect(readerLanguageOf(undefined)).toBe('en')
  })
})

describe('who may have readers', () => {
  it("needs the permission of the owner, and the owner's own keys", async () => {
    const asked: string[] = []
    const rule = (held: boolean, service: boolean): ReaderRule =>
      new ReaderRule(
        (owner) => {
          asked.push(owner)
          return Promise.resolve(held)
        },
        () => Promise.resolve(service)
      )
    expect(await rule(true, false).verdictOf('owner')).toBe(READER_VERDICT.Allowed)
    expect(await rule(true, false).allows('owner')).toBe(true)
    expect(await rule(false, false).verdictOf('owner')).toBe(READER_VERDICT.NoPermission)
    expect(await rule(true, true).verdictOf('owner')).toBe(READER_VERDICT.ServiceKeys)
    expect(await rule(false, true).allows('owner')).toBe(false)
    expect(new Set(asked)).toEqual(new Set(['owner']))
  })
})

/** A store of links in memory, for what needs no database. */
class MemoryLinks implements Pick<
  ReaderRepository,
  'addLink' | 'linkById' | 'linkByDigest' | 'links' | 'sealedCodeOf' | 'cancelLink'
> {
  private readonly stored = new Map<string, StoredLink & { sealed: string }>()
  botKnown = true

  addLink(link: Parameters<ReaderRepository['addLink']>[0]): Promise<boolean> {
    if (!this.botKnown && link.botId !== undefined) return Promise.resolve(false)
    this.stored.set(link.id, {
      id: link.id,
      digest: link.digest,
      sealed: link.sealedCode,
      botDeleted: false,
      language: link.language,
      createdBy: link.createdBy,
      createdAt: link.createdAt,
      came: 0,
      ...(link.botId !== undefined && { botId: link.botId, botName: 'News' })
    })
    return Promise.resolve(true)
  }

  linkById(id: string): Promise<StoredLink | null> {
    return Promise.resolve(this.stored.get(id) ?? null)
  }

  linkByDigest(digest: string): Promise<StoredLink | null> {
    return Promise.resolve([...this.stored.values()].find((link) => link.digest === digest) ?? null)
  }

  links(): Promise<readonly StoredLink[]> {
    return Promise.resolve([...this.stored.values()])
  }

  sealedCodeOf(id: string): Promise<string | null> {
    const link = this.stored.get(id)
    return Promise.resolve(link === undefined || link.cancelledAt !== undefined ? null : link.sealed)
  }

  cancelLink(id: string, at: Date): Promise<boolean> {
    const link = this.stored.get(id)
    if (link === undefined || link.cancelledAt !== undefined) return Promise.resolve(false)
    this.stored.set(id, { ...link, cancelledAt: at })
    return Promise.resolve(true)
  }
}

describe('the invitation links', () => {
  let store: MemoryLinks
  let made = 0
  const linksOf = (botName: string): ReaderLinks => {
    store = new MemoryLinks()
    return new ReaderLinks(
      store as unknown as ReaderRepository,
      cipher,
      botName,
      'https://flow.example/',
      clock,
      () => `id-${String(made++)}`
    )
  }

  it('makes no link where the service has no Telegram bot, or for a bot that is not there', async () => {
    const without = linksOf('')
    expect(await without.make({ language: 'uk', by: 'admin' })).toMatchObject({
      ok: false,
      error: LINK_REFUSAL.NoServiceBot
    })
    expect(await without.show('id-0')).toBeNull()
    expect(await without.read(newInvitationCode())).toBeNull()

    const links = linksOf('flow_bot')
    store.botKnown = false
    expect(await links.make({ language: 'uk', by: 'admin', botId: 'gone' })).toMatchObject({
      ok: false,
      error: LINK_REFUSAL.NoSuchBot
    })
  })

  it('makes a link, shows it again, lists it without its code, and cancels it once', async () => {
    const links = linksOf('flow_bot')
    const result = await links.make({ language: 'de', by: 'admin', botId: 'bot' })
    if (!result.ok) throw new Error('not made')
    const shown = result.value
    expect(shown).toMatchObject({ language: 'de', botId: 'bot', botName: 'News', came: 0, createdBy: 'admin' })
    expect(shown.telegramUrl).toBe(`https://t.me/flow_bot?start=${shown.code}`)
    expect(await links.show(shown.id)).toEqual(shown)
    expect(JSON.stringify(await links.list())).not.toContain(shown.code)
    expect(await links.read(shown.code)).toEqual({ language: 'de', botName: 'News', telegramUrl: shown.telegramUrl })

    expect(await links.cancel(shown.id)).toBe(true)
    expect(await links.cancel(shown.id)).toBe(false)
    expect(await links.show(shown.id)).toBeNull()
    expect(await links.read(shown.code)).toBeNull()
    expect(await links.show('unknown')).toBeNull()
  })

  it('answers no such bot when the link was erased between its writing and its reading', async () => {
    const links = linksOf('flow_bot')
    store.linkById = (): Promise<StoredLink | null> => Promise.resolve(null)
    expect(await links.make({ language: 'uk', by: 'admin' })).toMatchObject({
      ok: false,
      error: LINK_REFUSAL.NoSuchBot
    })
  })

  it("has two addresses for one code: straight to Telegram, and through the website's page in the link's language", async () => {
    const links = linksOf('flow_bot')
    const result = await links.make({ language: 'pl', by: 'admin' })
    if (!result.ok) throw new Error('not made')
    const { code, telegramUrl, siteUrl } = result.value
    expect(telegramUrl).toBe(`https://t.me/flow_bot?start=${code}`)
    // The site's address is joined once whether it ends in a slash or not
    expect(siteUrl).toBe(`https://flow.example/pl/invite/${code}`)
    expect(siteAddressOf('https://flow.example//', 'uk', 'abc')).toBe('https://flow.example/uk/invite/abc')
    expect((await links.show(result.value.id))?.siteUrl).toBe(siteUrl)
  })

  it('shows no code that does not open (another key)', async () => {
    const links = linksOf('flow_bot')
    const result = await links.make({ language: 'uk', by: 'admin' })
    if (!result.ok) throw new Error('not made')
    const other = new ReaderLinks(
      {
        linkById: (id: string) => store.linkById(id),
        sealedCodeOf: (id: string) => store.sealedCodeOf(id)
      } as unknown as ReaderRepository,
      new SymmetricSecretCipher(Buffer.alloc(32, 9).toString('base64url')),
      'flow_bot',
      'https://flow.example',
      clock,
      () => 'x'
    )
    expect(await other.show(result.value.id)).toBeNull()
  })
})

describe('the answer of the bot to a person by an invitation', () => {
  const person = { telegramId: '7', name: 'Pat', phoneLanguage: 'fr' }
  const code = newInvitationCode()
  const link = (more: Partial<StoredLink> = {}): StoredLink => ({
    id: 'link',
    digest: digestOfInvitation(code),
    botDeleted: false,
    language: 'uk',
    createdAt: now,
    came: 0,
    ...more
  })

  function chatOf(
    stored: StoredLink | null,
    outcome: (typeof ARRIVAL)[keyof typeof ARRIVAL] = ARRIVAL.Came,
    language: ReaderLanguage = 'uk'
  ): { chat: ReaderChat; admitted: jest.Mock } {
    const admitted = jest.fn(() =>
      Promise.resolve({
        outcome,
        reader: { telegramId: '7', name: 'Pat', language, state: 'active' as const, wantsBack: false }
      })
    )
    const repository = { linkByDigest: () => Promise.resolve(stored), admit: admitted } as unknown as ReaderRepository
    return { chat: new ReaderChat(repository, { contact: 'c@x.test', siteUrl: '' }, clock, log), admitted }
  }

  it('lets a person in by a link that works, with the bot of the link', async () => {
    const { chat, admitted } = chatOf(link({ botId: 'bot' }))
    expect(chat.isInvitation(code)).toBe(true)
    expect(await chat.invited(person, code)).toBe('Готово. Дописи надходитимуть сюди.')
    expect(admitted).toHaveBeenCalledWith({ person, linkId: 'link', botId: 'bot', language: 'uk', now })
    const service = chatOf(link())
    await service.chat.invited(person, code)
    expect(service.admitted.mock.calls[0]?.[0]).not.toHaveProperty('botId')
  })

  it("answers a link that never was, one cancelled and one of a deleted bot alike, in the phone's language", async () => {
    const answers = await Promise.all(
      [null, link({ cancelledAt: now }), link({ botDeleted: true })].map((stored) =>
        chatOf(stored).chat.invited(person, code)
      )
    )
    expect(new Set(answers).size).toBe(1)
    expect(answers[0]).toBe(readerReplyText('ended', 'fr', { contact: '', siteUrl: '' }))
  })

  it('answers as an ended link when the link is erased between the reading and the writing', async () => {
    const repository = {
      linkByDigest: () => Promise.resolve(link()),
      admit: () => Promise.reject(new Error('foreign key'))
    } as unknown as ReaderRepository
    const chat = new ReaderChat(repository, { contact: '', siteUrl: '' }, clock, log)
    expect(await chat.invited(person, code)).toBe(readerReplyText('ended', 'fr', { contact: '', siteUrl: '' }))
  })

  it('keeps a removed person out and says so in their language', async () => {
    const { chat } = chatOf(link(), ARRIVAL.Removed, 'de')
    expect(await chat.invited(person, code)).toContain('c@x.test')
  })

  it('answers what a reader writes by their state, and nothing for one who is no reader', async () => {
    const reader = (state: 'active' | 'stopped' | 'removed'): Reader => ({
      telegramId: '7',
      name: 'Pat',
      language: 'en' as const,
      state,
      wantsBack: false
    })
    const chatFor = (state: 'active' | 'stopped' | 'removed' | null): ReaderChat =>
      new ReaderChat(
        { noted: () => Promise.resolve(state === null ? null : reader(state)) } as unknown as ReaderRepository,
        { contact: 'c@x.test', siteUrl: '' },
        clock,
        log
      )
    expect(await chatFor(null).wrote(person, 'other')).toBeNull()
    expect(await chatFor('active').wrote(person, 'other')).toBe('To change anything, write to c@x.test')
    expect(await chatFor('active').wrote(person, 'start')).toBe('Done. The posts will come here.')
    expect(await chatFor('stopped').wrote(person, 'start')).toBe('To change anything, write to c@x.test')
    expect(await chatFor('active').wrote(person, 'stop')).toBe('Done. Nothing more will be sent here.')
    expect(await chatFor('removed').wrote(person, 'stop')).toContain('No posts are sent here now')
  })
})

describe("the service's bot with readers", () => {
  const sent: string[] = []
  const api = {
    updates: () => Promise.resolve([]),
    send: (_chat: string, text: string) => Promise.resolve(void sent.push(text))
  }
  const repository = (chat: boolean, left: boolean): ChatRepository =>
    ({
      chatOfTelegram: () => Promise.resolve(chat ? { userId: 'u', chatId: '1', name: 'n', joinedAt: now } : null),
      claimCode: () => Promise.resolve(null),
      leaveOfTelegram: () => Promise.resolve(left)
    }) as unknown as ChatRepository
  const readers = (text: string | null): ReaderChats => ({
    isInvitation: (code) => code.length === INVITATION_CODE_LENGTH,
    invited: () => Promise.resolve('by invitation'),
    wrote: () => Promise.resolve(text),
    touched: () => Promise.resolve()
  })
  const answers = (chats: ChatRepository, chat: ReaderChats | null): AnswerUpdates =>
    new AnswerUpdates(chats, api, clock, '', log, null, chat)

  beforeEach(() => {
    sent.length = 0
  })

  it('hands a Start by an invitation to the readers, and any other Start to the one-time code as before', async () => {
    const handler = answers(repository(false, false), readers(null))
    await handler.handle({ kind: 'start', chatId: '1', language: 'en', name: 'Pat', code: 'a'.repeat(43) })
    expect(sent).toEqual(['by invitation'])
    await handler.handle({ kind: 'start', chatId: '1', language: 'en', name: 'Pat', code: 'a'.repeat(22) })
    expect(sent.at(-1)).toContain('has ended or was used')
  })

  it("answers a reader who has no account, and leaves an account's chat its own answers", async () => {
    await answers(repository(false, false), readers('for the reader')).handle({
      kind: 'other',
      chatId: '1',
      language: 'en'
    })
    expect(sent).toEqual(['for the reader'])
    await answers(repository(true, false), readers('for the reader')).handle({
      kind: 'other',
      chatId: '1',
      language: 'en'
    })
    expect(sent.at(-1)).toContain('I only send your posts here')
    await answers(repository(false, false), readers(null)).handle({ kind: 'other', chatId: '1', language: 'en' })
    expect(sent.at(-1)).toContain('I only send your posts here')
  })

  it('answers /stop of a chat as before, of a reader in their words, and of no one as before', async () => {
    await answers(repository(true, true), readers('for the reader')).handle({
      kind: 'stop',
      chatId: '1',
      language: 'en'
    })
    expect(sent.at(-1)).toContain('This chat is left')
    await answers(repository(false, false), readers('for the reader')).handle({
      kind: 'stop',
      chatId: '1',
      language: 'en'
    })
    expect(sent.at(-1)).toBe('for the reader')
    await answers(repository(false, false), readers(null)).handle({ kind: 'stop', chatId: '1', language: 'en' })
    expect(sent.at(-1)).toContain('not joined')
    await answers(repository(false, false), null).handle({ kind: 'stop', chatId: '1', language: 'en' })
    expect(sent.at(-1)).toContain('not joined')
  })

  it('names the person who wrote, by the labels Telegram tells', () => {
    const payload = {
      update_id: 1,
      message: {
        chat: { id: 9, type: 'private' },
        from: { first_name: 'Pat', last_name: 'Lee', username: 'pat', language_code: 'uk' },
        text: '/start abc'
      }
    }
    expect(incomingOf(payload).said).toEqual({
      kind: 'start',
      chatId: '9',
      username: 'pat',
      fullName: 'Pat Lee',
      phoneLanguage: 'uk',
      language: 'uk',
      name: '@pat',
      code: 'abc'
    })
    expect(incomingOf({ ...payload, message: { ...payload.message, text: 'hello' } }).said).toMatchObject({
      kind: 'other',
      username: 'pat',
      fullName: 'Pat Lee'
    })
    expect(incomingOf({ ...payload, message: { ...payload.message, text: '/stop' } }).said).toMatchObject({
      kind: 'stop',
      fullName: 'Pat Lee'
    })
  })
})

describe("what the service's bot sets before it listens", () => {
  it('sets one description for each language and one for every other', async () => {
    const set: (string | undefined)[] = []
    const describe = { describe: (_text: string, language?: string) => Promise.resolve(void set.push(language)) }
    await new DescribeBot(describe, ['uk', 'en'], (language) => language).run()
    expect(set).toEqual(['uk', 'en', undefined])
  })

  it('is told of, and listens all the same, when the setting fails', async () => {
    const warn = jest.fn()
    const polling = new PollUpdates(
      { updates: () => Promise.resolve([]) },
      { handle: () => Promise.resolve() },
      { ...log, warn },
      () => Promise.resolve(),
      () => Promise.reject(new Error('refused'))
    )
    await polling.run(AbortSignal.abort())
    await new Promise((resolve) => setImmediate(resolve))
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

describe('the readers module', () => {
  it("makes its readers, its links and its rule of a store, a key and the bot's name", () => {
    const providers = Reflect.getMetadata('providers', ReadersModule) as {
      provide: symbol
      useFactory: (...args: unknown[]) => unknown
    }[]
    const made = (token: symbol, ...args: unknown[]): unknown =>
      providers.find((provider) => provider.provide === token)?.useFactory(...args)
    const database = {}
    expect(made(READERS, database)).toBeInstanceOf(Readers)
    expect(made(READER_LINKS, database, { cipher }, 'flow_bot', clock)).toBeInstanceOf(ReaderLinks)
    expect(made(READER_RULE, database, clock)).toBeInstanceOf(ReaderRule)
  })
})
