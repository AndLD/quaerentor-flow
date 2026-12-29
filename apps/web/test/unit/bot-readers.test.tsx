import {
  type AdminReader,
  type BotReaders,
  type BotConfiguration,
  DESTINATION_MODE,
  type ReaderLanguageCode
} from '@quaerentor/contracts'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { Channels } from '../../src/components/bots/channels/channels'
import { PostForm } from '../../src/components/bots/post/post-form'
import { isDigest, withDigest } from '../../src/lib/bots/digest'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

jest.mock('../../src/components/bots/channels/connect-channel-card', () => ({ ConnectChannelCard: () => null }))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/bots',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() })
}))

const CHAT = 'GET /api/account/telegram'
const BOTS = 'GET /api/account/telegram-bots'
const SAVE = `PUT /api/bots/${BOT_ID}`
const SEARCH = 'POST /api/admin/readers/search'
const LINKS = 'POST /api/admin/readers/links'
const LINK_ID = '00000000-0000-4000-8000-0000000000c1'
const joined = { available: true, chat: { name: '@ann', joinedAt: '2026-12-21T10:10:00.000Z' } }
const reader = (id: string, more: Partial<AdminReader> = {}): AdminReader => ({
  telegramId: id,
  nickname: `nick${id}`,
  name: `Name ${id}`,
  language: 'uk',
  languageOfAccount: false,
  state: 'active',
  wantsBack: false,
  stoppedWhileRemoved: false,
  since: '2026-12-20T10:00:00.000Z',
  stateAt: null,
  bots: [],
  account: null,
  ...more
})
const readers = (list: AdminReader[], more: Partial<BotReaders> = {}): BotReaders => ({
  language: 'en',
  readers: list,
  more: false,
  links: [],
  ...more
})
const withDigestOff = { ...richBot, configuration: withDigest(richBot.configuration, 'uk', DESTINATION_MODE.Off) }
const card = (): HTMLElement => screen.getByRole('region', { name: 'Digest to your private chat' })
const tick = (): Promise<void> =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(3000)
  })

describe("a bot's readers in the card of its digest", () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('shows the card as it was where the owner has no readers to manage: none of the words, no list', async () => {
    stubApi({ [CHAT]: () => json(joined), [BOTS]: () => json({ joined: true, bots: [], managerDown: false }) })
    renderIn('en', <Channels bot={richBot} readers={null} />)
    await tick()

    expect(card()).toHaveTextContent('Joined as @ann')
    expect(within(card()).queryByTestId('bot-readers')).not.toBeInTheDocument()
    expect(within(card()).queryByText('Readers')).not.toBeInTheDocument()
    expect(screen.queryByTestId('readers-no-key')).not.toBeInTheDocument()
  })

  it('lists the owner’s own chat first, on or off, and the readers with their state, and takes one out', async () => {
    const asked = stubApi({
      [CHAT]: () => json(joined),
      [BOTS]: () => json({ joined: true, bots: [], managerDown: false }),
      [`DELETE /api/admin/readers/7001/bots/${BOT_ID}`]: () => json(reader('7001'))
    })
    renderIn(
      'en',
      <Channels bot={withDigestOff} readers={readers([reader('7001'), reader('7002', { state: 'stopped' })])} />
    )
    await tick()
    const entries = within(screen.getByRole('list', { name: 'Who gets the posts' })).getAllByRole('listitem')

    expect(entries[0]).toHaveTextContent('Your private chat')
    expect(entries[0]).toHaveTextContent('The digest is off')
    expect(entries[1]).toHaveTextContent('@nick7001')
    expect(entries[1]).toHaveTextContent('Gets the posts')
    expect(entries[2]).toHaveTextContent('Stopped by themselves')

    fireEvent.click(within(entries[1] as HTMLElement).getByRole('button', { name: 'Take nick7001 out of this bot' }))
    await tick()

    expect(
      asked.some(({ method, path }) => method === 'DELETE' && path === `/api/admin/readers/7001/bots/${BOT_ID}`)
    ).toBe(true)
    expect(screen.queryByText('@nick7001')).not.toBeInTheDocument()
    expect(screen.getByText('@nick7002')).toBeInTheDocument()
  })

  it('keeps the digest, only off, when the owner switches their chat off while a reader gets the posts', async () => {
    const live = { ...richBot, version: 5, configuration: withDigest(richBot.configuration, 'uk') }
    const asked = stubApi({
      [CHAT]: () => json(joined),
      [BOTS]: () => json({ joined: true, bots: [], managerDown: false }),
      [SAVE]: () => json(withDigestOff)
    })
    renderIn('en', <Channels bot={live} readers={readers([reader('7001')])} />)
    await tick()

    fireEvent.click(within(card()).getByRole('button', { name: 'Switch the digest off' }))
    await tick()

    const sent = asked.find(({ method }) => method === 'PUT')?.body as { configuration: BotConfiguration }
    expect(sent.configuration.destinations.find(isDigest)?.mode).toBe(DESTINATION_MODE.Off)
    // The owner's chat is off, and the readers are still the list's
    expect(card()).toHaveTextContent('@nick7001')
    expect(screen.queryByText(/last live/i)).not.toBeInTheDocument()
  })

  it('adds a reader from those who came by an invitation, warns of a language and gives the bot a digest first where it has none', async () => {
    const asked = stubApi({
      [CHAT]: () => json(joined),
      [BOTS]: () => json({ joined: true, bots: [], managerDown: false }),
      [SEARCH]: () =>
        json({
          readers: [
            reader('7003', { language: 'en' }),
            reader('7004', { bots: [{ id: BOT_ID, name: 'News', language: 'uk' }] })
          ],
          next: null
        }),
      [SAVE]: () => json(withDigestOff),
      [`PUT /api/admin/readers/7003/bots/${BOT_ID}`]: () =>
        json(reader('7003', { language: 'en', bots: [{ id: BOT_ID, name: 'News', language: 'uk' }] }))
    })
    renderIn('en', <Channels bot={richBot} readers={readers([])} />)
    await tick()
    expect(card()).toHaveTextContent('No reader yet')

    fireEvent.click(within(card()).getByRole('button', { name: 'Add a reader' }))
    await tick()
    const candidates = within(screen.getByRole('list', { name: 'People who can be added' }))

    // Someone who is on this bot already is not offered
    expect(candidates.getAllByRole('listitem')).toHaveLength(1)
    expect(candidates.getByRole('listitem')).toHaveTextContent('@nick7003')
    // The bot writes in Ukrainian, the person is spoken to in English: a caution that stops nothing
    expect(candidates.getByRole('status')).toHaveTextContent('The posts of this bot are in Ukrainian')
    expect(candidates.getByRole('status')).toHaveTextContent('You can go on')
    expect(asked.find(({ path }) => path === '/api/admin/readers/search')?.body).toMatchObject({ state: 'active' })

    fireEvent.click(candidates.getByRole('button', { name: 'Add nick7003 to this bot' }))
    await tick()

    const puts = asked.filter(({ method }) => method === 'PUT').map(({ path }) => path)
    // The bot had no digest: it gets one with the owner's chat off, and then the reader is added
    expect(puts).toEqual([`/api/bots/${BOT_ID}`, `/api/admin/readers/7003/bots/${BOT_ID}`])
    const ensured = asked.find(({ path }) => path === `/api/bots/${BOT_ID}`)?.body as {
      configuration: BotConfiguration
    }
    expect(ensured.configuration.destinations.find(isDigest)?.mode).toBe(DESTINATION_MODE.Off)
    expect(screen.getByRole('list', { name: 'Who gets the posts' })).toHaveTextContent('@nick7003')
  })

  it('says in one line why nothing goes to readers where the bot has no key to work on', async () => {
    stubApi({ [CHAT]: () => json(joined), [BOTS]: () => json({ joined: true, bots: [], managerDown: false }) })
    renderIn('en', <Channels bot={withDigestOff} readers={readers([reader('7001')])} keyMissing />)
    await tick()

    expect(screen.getByTestId('readers-no-key')).toHaveTextContent('this bot has no key to work on')
    expect(within(screen.getByTestId('readers-no-key')).getByRole('link', { name: 'Add a key' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/keys`
    )
  })

  it('shows the language of the bot before a link is made, warns where the reader’s differs, and shows a working link again and makes none', async () => {
    const copied: string[] = []
    Object.assign(navigator, { clipboard: { writeText: (text: string) => Promise.resolve(void copied.push(text)) } })
    const made = {
      id: LINK_ID,
      botId: BOT_ID,
      botName: 'News',
      botDeleted: false,
      language: 'en',
      botLanguage: 'uk',
      madeBy: null,
      createdAt: '2026-12-20T10:00:00.000Z',
      cancelledAt: null,
      came: 0,
      telegramUrl: 'https://t.me/flow_bot?start=CODE',
      siteUrl: 'https://flow.example/en/invite/CODE'
    }
    const asked = stubApi({
      [CHAT]: () => json(joined),
      [BOTS]: () => json({ joined: true, bots: [], managerDown: false }),
      [LINKS]: () => json(made, 201),
      [`GET /api/admin/readers/links/${LINK_ID}`]: () => json(made)
    })
    renderIn('en', <Channels bot={withDigestOff} readers={readers([], { links: [{ id: LINK_ID, language: 'uk' }] })} />)
    await tick()
    fireEvent.click(within(card()).getByRole('button', { name: 'Copy an invitation link' }))

    // The form has no bot to choose, and begins with the bot's language, which it says before the link is made
    expect(screen.queryByLabelText('For')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Language of the reader')).toHaveValue('uk')
    expect(screen.getByTestId('language-note')).toHaveTextContent('The posts of this bot are in Ukrainian')
    // A working link of the bot in this language is shown again, and none is made
    fireEvent.click(screen.getByRole('button', { name: 'Make the link' }))
    await tick()
    expect(asked.some(({ method, path }) => method === 'POST' && path === '/api/admin/readers/links')).toBe(false)
    expect(screen.getByRole('region', { name: 'A working link' })).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('copy-telegram'))
    await waitFor(() => {
      expect(copied).toEqual(['https://t.me/flow_bot?start=CODE'])
    })

    // Another language has no link yet, so one is made, with the warning that the person is spoken to in another language than the posts
    fireEvent.change(screen.getByLabelText('Language of the reader'), { target: { value: 'en' } })
    expect(screen.getByText(/the person will be spoken to in English/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Make the link' }))
    await tick()
    expect(asked.filter(({ method, path }) => method === 'POST' && path === '/api/admin/readers/links')).toHaveLength(1)
    expect(asked.find(({ path }) => path === '/api/admin/readers/links')?.body).toEqual({
      botId: BOT_ID,
      language: 'en'
    })
    expect(screen.getByRole('region', { name: 'The link is ready' })).toBeInTheDocument()
  })

  it('searches by a word, shows more of the list on a press, and tells when it fails to give the bot its digest', async () => {
    let page = 0
    const asked = stubApi({
      [CHAT]: () => json(joined),
      [BOTS]: () => json({ joined: true, bots: [], managerDown: false }),
      [SEARCH]: () => {
        page += 1
        return json({
          readers: [reader(`700${String(page)}`)],
          next: page <= 2 ? { at: '2026-12-20T10:00:00.000Z', id: '7001' } : null
        })
      },
      [SAVE]: () => refusal('version_conflict', 409)
    })
    renderIn('en', <Channels bot={richBot} readers={readers([])} />)
    await tick()
    fireEvent.click(within(card()).getByRole('button', { name: 'Add a reader' }))
    await tick()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nick' } })
    fireEvent.submit(screen.getByRole('searchbox').closest('form') as HTMLFormElement)
    await tick()
    expect(asked.filter(({ path }) => path === '/api/admin/readers/search').at(-1)?.body).toMatchObject({
      state: 'active',
      search: 'nick'
    })

    fireEvent.click(within(card()).getByRole('button', { name: 'Show more' }))
    await tick()
    expect(asked.filter(({ path }) => path === '/api/admin/readers/search').at(-1)?.body).toMatchObject({
      search: 'nick',
      after: { id: '7001' }
    })
    expect(within(card()).queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()

    // The bot has no digest, and saving it is refused: the reader is not added and the refusal is shown
    fireEvent.click(within(card()).getAllByRole('button', { name: /^Add nick/ })[0] as HTMLElement)
    await tick()
    expect(asked.some(({ method, path }) => method === 'PUT' && path.startsWith('/api/admin/readers'))).toBe(false)
    expect(within(card()).getAllByRole('alert').length).toBeGreaterThan(0)
  })

  it('names a person with no nickname by their name, and says so where no one can be added', async () => {
    let page = 0
    stubApi({
      [CHAT]: () => json(joined),
      [BOTS]: () => json({ joined: true, bots: [], managerDown: false }),
      [SEARCH]: () => {
        page += 1
        return json({ readers: page === 1 ? [reader('7005', { nickname: null, language: 'uk' })] : [], next: null })
      }
    })
    renderIn('en', <Channels bot={withDigestOff} readers={readers([])} />)
    await tick()
    fireEvent.click(within(card()).getByRole('button', { name: 'Add a reader' }))
    await tick()
    const candidate = within(screen.getByRole('list', { name: 'People who can be added' })).getByRole('listitem')
    expect(candidate).toHaveTextContent('Name 7005')
    expect(candidate).not.toHaveTextContent('@')
    // The bot and the person speak one language: nothing to warn of
    expect(within(candidate).queryByRole('status')).not.toBeInTheDocument()

    fireEvent.submit(screen.getByRole('searchbox').closest('form') as HTMLFormElement)
    await tick()
    expect(card()).toHaveTextContent('No one to add')
  })

  it('gives a bot that has readers and no digest a notice, and the digest with the owner’s own chat off on one press', async () => {
    const asked = stubApi({
      [CHAT]: () => json(joined),
      [BOTS]: () => json({ joined: true, bots: [], managerDown: false }),
      [SAVE]: () => json(withDigestOff)
    })
    renderIn('en', <Channels bot={richBot} readers={readers([reader('7001')])} />)
    await tick()
    expect(card()).toHaveTextContent('no digest to send their posts through')

    fireEvent.click(within(card()).getByRole('button', { name: 'Send posts to readers' }))
    await tick()

    const sent = asked.find(({ method }) => method === 'PUT')?.body as { configuration: BotConfiguration }
    expect(sent.configuration.destinations.find(isDigest)?.mode).toBe(DESTINATION_MODE.Off)
    expect(card()).not.toHaveTextContent('no digest to send their posts through')
  })

  it('does not ask to switch the owner’s own chat off as the last live channel while readers get the posts, and asks where none do', async () => {
    const live = { ...richBot, configuration: withDigest({ ...richBot.configuration, destinations: [] }, 'uk') }
    const asked = stubApi({
      [CHAT]: () => json(joined),
      [BOTS]: () => json({ joined: true, bots: [], managerDown: false }),
      [SAVE]: () => json(withDigestOff)
    })
    renderIn('en', <Channels bot={live} readers={readers([reader('7001')])} />)
    await tick()
    fireEvent.click(within(card()).getByRole('radio', { name: 'Off' }))
    await tick()
    expect(asked.some(({ method }) => method === 'PUT')).toBe(true)
  })

  it('asks it of a bot whose readers are none', async () => {
    const live = { ...richBot, configuration: withDigest({ ...richBot.configuration, destinations: [] }, 'uk') }
    stubApi({ [CHAT]: () => json(joined), [BOTS]: () => json({ joined: true, bots: [], managerDown: false }) })
    renderIn('en', <Channels bot={live} readers={readers([])} />)
    await tick()
    fireEvent.click(within(card()).getByRole('radio', { name: 'Off' }))
    await tick()
    expect(card()).toHaveTextContent('is the last live channel')
  })

  it('refuses nothing it cannot say: a refused take-out shows the refusal', async () => {
    stubApi({
      [CHAT]: () => json(joined),
      [BOTS]: () => json({ joined: true, bots: [], managerDown: false }),
      [`DELETE /api/admin/readers/7001/bots/${BOT_ID}`]: () => refusal('not_found', 404)
    })
    renderIn('en', <Channels bot={withDigestOff} readers={readers([reader('7001')])} />)
    await tick()
    fireEvent.click(screen.getByRole('button', { name: 'Take nick7001 out of this bot' }))
    await tick()

    expect(screen.getByText('@nick7001')).toBeInTheDocument()
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0)
  })
})

describe('the language of the posts of a bot with readers', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  const languages = (...codes: ReaderLanguageCode[]): ReaderLanguageCode[] => codes

  it('warns, and stops nothing, where it is changed to one that some readers do not speak', async () => {
    stubApi({ 'POST /api/post-previews': () => json({ messages: [{ kind: 'text', body: 'x' }] }) })
    renderIn('en', <PostForm bot={richBot} timeZone="Europe/Berlin" readerLanguages={languages('uk', 'en', 'en')} />)
    await act(() => jest.advanceTimersByTimeAsync(500))

    // The bot writes in Ukrainian: two of the three readers speak English
    expect(screen.getByTestId('readers-language-warning')).toHaveTextContent(
      '2 readers of this bot speak another language'
    )
    fireEvent.change(screen.getByLabelText('Language of the posts'), { target: { value: 'en' } })
    expect(screen.getByTestId('readers-language-warning')).toHaveTextContent(
      '1 reader of this bot speaks another language'
    )
    expect(screen.getAllByRole('button', { name: /Save/ })[0]).toBeEnabled()
  })

  it('says nothing to a bot without readers, nor where all of them speak its language', async () => {
    stubApi({ 'POST /api/post-previews': () => json({ messages: [{ kind: 'text', body: 'x' }] }) })
    renderIn('en', <PostForm bot={richBot} timeZone="Europe/Berlin" />)
    await act(() => jest.advanceTimersByTimeAsync(500))
    expect(screen.queryByTestId('readers-language-warning')).not.toBeInTheDocument()
    renderIn('en', <PostForm bot={richBot} timeZone="Europe/Berlin" readerLanguages={languages('uk', 'uk')} />)
    expect(screen.queryByTestId('readers-language-warning')).not.toBeInTheDocument()
  })
})

describe('the test post of the digest and its readers (I-238)', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  const testing = { ...richBot, configuration: withDigest(richBot.configuration, 'uk', DESTINATION_MODE.Test) }
  const digestId = testing.configuration.destinations.find(isDigest)?.id ?? ''
  const COUNT = `GET /api/bots/${BOT_ID}/destinations/${digestId}/test-post`
  const POST = `POST /api/bots/${BOT_ID}/destinations/${digestId}/test-post`
  const BOTS_OF_USER = {
    [CHAT]: () => json(joined),
    [BOTS]: () => json({ joined: true, bots: [], managerDown: false })
  }
  const press = (): void => {
    fireEvent.click(within(card()).getByRole('button', { name: 'Post a test here' }))
  }

  it('says before the press who gets the post, and says the same after it, with no question', async () => {
    const asked = stubApi({
      ...BOTS_OF_USER,
      [COUNT]: () => json({ readers: 3 }),
      [POST]: () => json({ id: 'run-1' })
    })
    renderIn('en', <Channels bot={testing} readers={readers([reader('7001')])} />)
    await tick()

    expect(card()).toHaveTextContent('Goes to you and 3 readers')
    expect(card()).toHaveTextContent('and the readers of this bot get it too')
    press()
    await tick()

    expect(asked.some(({ method, path }) => method === 'POST' && path.endsWith('/test-post'))).toBe(true)
    expect(card()).toHaveTextContent('A test post is on its way to you and 3 readers.')
    expect(within(card()).queryByRole('group')).not.toBeInTheDocument()
  })

  it('keeps the button from being pressed before the number is known, and lets it be pressed when it cannot be read', async () => {
    let answer: (value: Response) => void = () => undefined
    stubApi({ ...BOTS_OF_USER, [COUNT]: () => new Promise<Response>((resolve) => (answer = resolve)) })
    renderIn('en', <Channels bot={testing} readers={readers([reader('7001')])} />)
    await tick()
    expect(within(card()).getByRole('button', { name: 'Post a test here' })).toBeDisabled()
    answer(json({ readers: 2 }))
    await tick()
    expect(within(card()).getByRole('button', { name: 'Post a test here' })).toBeEnabled()
    expect(card()).toHaveTextContent('Goes to you and 2 readers')
  })

  it('uses the singular for one reader', async () => {
    stubApi({ ...BOTS_OF_USER, [COUNT]: () => json({ readers: 1 }) })
    renderIn('en', <Channels bot={testing} readers={readers([reader('7001')])} />)
    await tick()

    expect(card()).toHaveTextContent('Goes to you and 1 reader')
    expect(card()).not.toHaveTextContent('1 readers')
  })

  it('shows the card as it was with no reader: no line, the hint and the answer of a channel', async () => {
    stubApi({ ...BOTS_OF_USER, [COUNT]: () => json({ readers: 0 }), [POST]: () => json({ id: 'run-1' }) })
    renderIn('en', <Channels bot={testing} readers={readers([])} />)
    await tick()

    expect(card()).not.toHaveTextContent('Goes to')
    expect(card()).toHaveTextContent('gets a post only when you press “Post a test here”')
    expect(card()).not.toHaveTextContent('readers of this bot get it too')
    press()
    await tick()
    expect(card()).toHaveTextContent('A test post is on its way to Your private chat.')
  })

  it('asks nothing of the API for a user who has no readers to manage', async () => {
    const asked = stubApi({ ...BOTS_OF_USER })
    renderIn('en', <Channels bot={testing} readers={null} />)
    await tick()

    expect(asked.some(({ path }) => path.endsWith('/test-post'))).toBe(false)
    expect(card()).not.toHaveTextContent('Goes to')
  })

  it('offers the test where the owner has joined no chat but the readers can be reached, and says it goes to them alone', async () => {
    stubApi({
      [CHAT]: () => json({ available: true }),
      [BOTS]: () => json({ joined: false, bots: [], managerDown: false }),
      [COUNT]: () => json({ readers: 2 }),
      [POST]: () => json({ id: 'run-1' })
    })
    renderIn('en', <Channels bot={testing} readers={readers([reader('7001'), reader('7002')])} />)
    await tick()

    expect(card()).toHaveTextContent('Goes to 2 readers (your own chat is not joined)')
    press()
    await tick()
    expect(card()).toHaveTextContent('A test post is on its way to 2 readers.')
  })

  it('does not offer the test where nobody gets it: no chat joined and no reader who can be reached', async () => {
    stubApi({
      [CHAT]: () => json({ available: true }),
      [BOTS]: () => json({ joined: false, bots: [], managerDown: false })
    })
    renderIn('en', <Channels bot={testing} readers={readers([reader('7001', { state: 'stopped' })])} />)
    await tick()

    expect(within(card()).queryByRole('button', { name: 'Post a test here' })).not.toBeInTheDocument()
  })
})
