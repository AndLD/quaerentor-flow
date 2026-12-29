import { type BotProposal, type IdeaAllowance, type TestMode, UNLIMITED } from '@quaerentor/contracts'
import { renderToString } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { IdeaCard } from '../../src/components/bots/idea/idea-card'
import { KeptCard } from '../../src/components/bots/runs/kept-card'
import { WiderRunCard } from '../../src/components/bots/test/wider-run-card'
import { messages } from '../../src/i18n/messages'
import { botOfProposal } from '../../src/lib/bots/new-bot'
import { draftOf, proposalOfDraft } from '../../src/lib/bots/proposal-draft'
import { IDEA_POLL_MS } from '../../src/lib/bots/use-idea'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/bots',
  useRouter: () => mockRouter
}))

const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

const IDEA_ID = '00000000-0000-4000-8000-0000000000d1'
const RUN_ID = '00000000-0000-4000-8000-0000000000e1'

const mode: TestMode = {
  residence: 'outside',
  regionRefused: false,
  ready: true,
  wider: false,
  left: 5,
  leftToday: 3,
  waiting: false,
  closed: false,
  serviceKeys: false
}

/** Ten of ten left, no window begun: the line stands only for a user who may make more bots than that, which these tests' limit of one bot never is. */
const ALLOWANCE: IdeaAllowance = {
  most: 10,
  left: 10,
  resetsAt: null,
  serviceUsedUp: false,
  readAt: '2026-12-29T10:00:00.000Z'
}

const proposal: BotProposal = {
  name: 'Bikes in Kyiv',
  description: 'Discounts on bicycles for children in Kyiv',
  language: 'en',
  lookBackHours: 72,
  topics: [{ name: 'Discounts', icon: '🚲', queries: ['children bicycle sale Kyiv'], words: ['bicycle', 'sale'] }],
  exclude: [{ group: 'Used', words: ['second hand'] }],
  narrowed: true,
  web: false,
  caveat: ''
}

const answered = (rest: object) => () => json({ id: IDEA_ID, sentence: 'bikes', ...rest })

/** The page asks for the answer a while after the sentence is sent. */
const POLLED = { timeout: IDEA_POLL_MS * 3 }

/** Sends the sentence and waits for what the poll brings. */
async function ask(shown: string | RegExp, sentence = 'discounts on bikes'): Promise<void> {
  type('What do you want to follow?', sentence)
  press('Propose a bot')
  await screen.findByText(shown, undefined, POLLED)
}

describe('a bot from a sentence', () => {
  it('shows the proposal, lets it be changed, makes the bot and runs a test of it', async () => {
    const asked = stubApi({
      'POST /api/bot-ideas': answered({ state: 'thinking' }),
      [`GET /api/bot-ideas/${IDEA_ID}`]: answered({ state: 'ready', proposal }),
      'POST /api/bots': () => json({ ...richBot, id: BOT_ID }, 201),
      [`POST /api/bots/${BOT_ID}/runs/test`]: () => json({ id: RUN_ID })
    })
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey={false}
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
        offersTest
      />
    )
    await ask(/a narrower bot is proposed/)

    type('Name', 'My bikes')
    press('Run a free test')

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/bots/${BOT_ID}/runs/${RUN_ID}`)
    })
    expect(asked.find(({ path }) => path === '/api/bots')).toMatchObject({
      body: {
        name: 'My bikes',
        configuration: {
          language: 'en',
          lookBackHours: 72,
          topics: [{ id: 'topic-1', name: 'Discounts', icon: '🚲' }],
          include: [{ topicId: 'topic-1', words: ['bicycle', 'sale'], queries: ['children bicycle sale Kyiv'] }],
          exclude: [{ group: 'Used', words: ['second hand'] }]
        }
      }
    })
  })

  it('makes the bot without a run on a key of its user, and goes to its page', async () => {
    stubApi({
      'POST /api/bot-ideas': answered({ state: 'thinking' }),
      [`GET /api/bot-ideas/${IDEA_ID}`]: answered({ state: 'ready', proposal }),
      'POST /api/bots': () => json({ ...richBot, id: BOT_ID }, 201)
    })
    renderIn(
      'en',
      <IdeaCard
        mode={{ ...mode, ready: false, closed: true }}
        ownKey
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
      />
    )
    await ask('Your bot, as proposed')
    press('Make the bot')

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/bots/${BOT_ID}`)
    })
  })

  it('asks back with examples, and sends the one that is picked', async () => {
    const asked = stubApi({
      'POST /api/bot-ideas': answered({ state: 'thinking' }),
      [`GET /api/bot-ideas/${IDEA_ID}`]: answered({
        state: 'question',
        question: { text: 'What should it follow?', examples: ['news of space'] }
      })
    })
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey={false}
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
      />
    )
    await ask('What should it follow?', 'hello there')

    press('news of space')
    await waitFor(() => {
      expect(asked.filter(({ method }) => method === 'POST').at(-1)).toMatchObject({
        body: { sentence: 'news of space' }
      })
    })
  })

  it('asks for the language of the posts where the sentence is in another', async () => {
    const asked = stubApi({
      'POST /api/bot-ideas': answered({ state: 'thinking' }),
      [`GET /api/bot-ideas/${IDEA_ID}`]: answered({ state: 'language' })
    })
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey={false}
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
      />
    )
    await ask('In which language should the posts be?', 'rowery dla dzieci')

    press('Ukrainian')
    await waitFor(() => {
      expect(asked.filter(({ method }) => method === 'POST').at(-1)).toMatchObject({
        body: { sentence: 'bikes', language: 'uk' }
      })
    })
  })

  it.each([
    [{ state: 'refused', refusal: { kind: 'sales', topic: 'guns' } }, 'The sale of drugs or weapons is not served.'],
    [{ state: 'failed' }, /No proposal came/]
  ])('says why there is no proposal (%#)', async (outcome, text) => {
    stubApi({
      'POST /api/bot-ideas': answered({ state: 'thinking' }),
      [`GET /api/bot-ideas/${IDEA_ID}`]: answered(outcome)
    })
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey={false}
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
      />
    )
    await ask(text)
    expect(screen.getByRole('alert')).toHaveTextContent(text)
  })

  it("says that the day's bots from a sentence are used up", async () => {
    stubApi({ 'POST /api/bot-ideas': () => refusal('ideas_used', 429) })
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey={false}
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
      />
    )
    await ask(/Too many bots were set up/)
  })

  describe('after "Make one like this" on the landing page (task 21.11)', () => {
    afterEach(() => {
      document.cookie = 'example=; Path=/; Max-Age=0'
    })

    it('starts with the sentence of the kept example, which the person may change', () => {
      document.cookie = 'example=prices; Path=/'
      renderIn(
        'en',
        <IdeaCard
          mode={mode}
          ownKey={false}
          timeZone="Europe/Berlin"
          botLimit={1}
          sentenceLimit={500}
          botsUsed={0}
          allowance={ALLOWANCE}
        />
      )

      expect(screen.getByLabelText('What do you want to follow?')).toHaveValue(messages.en.Landing.examples.prices.idea)
      type('What do you want to follow?', 'Cheap flights')
      expect(screen.getByLabelText('What do you want to follow?')).toHaveValue('Cheap flights')
    })

    it('says the sentence in the language of the page, and lets the example go once it is sent', async () => {
      document.cookie = 'example=news; Path=/'
      stubApi({ 'POST /api/bot-ideas': answered({ state: 'thinking' }) })
      renderIn(
        'uk',
        <IdeaCard
          mode={mode}
          ownKey={false}
          timeZone="Europe/Berlin"
          botLimit={1}
          sentenceLimit={500}
          botsUsed={0}
          allowance={ALLOWANCE}
        />
      )

      expect(screen.getByLabelText('За чим ви хочете стежити?')).toHaveValue(messages.uk.Landing.examples.news.idea)
      fireEvent.click(screen.getByRole('button', { name: 'Запропонувати бота' }))
      await waitFor(() => {
        expect(document.cookie).not.toContain('example=')
      })
      expect(screen.getByLabelText('За чим ви хочете стежити?')).toHaveValue(messages.uk.Landing.examples.news.idea)
    })

    it('starts empty where the cookie holds no example of the page', () => {
      document.cookie = 'example=other; Path=/'
      renderIn(
        'en',
        <IdeaCard
          mode={mode}
          ownKey={false}
          timeZone="Europe/Berlin"
          botLimit={1}
          sentenceLimit={500}
          botsUsed={0}
          allowance={ALLOWANCE}
        />
      )

      expect(screen.getByLabelText('What do you want to follow?')).toHaveValue('')
    })
  })

  it('asks first where the user lives, where the key of the service would be spent', () => {
    renderIn(
      'en',
      <IdeaCard
        mode={{ ...mode, residence: 'unanswered' }}
        ownKey={false}
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
      />
    )
    expect(screen.getByRole('button', { name: 'No, I live elsewhere' })).toBeInTheDocument()
    expect(screen.queryByLabelText('What do you want to follow?')).not.toBeInTheDocument()
  })

  it.each([{ regionRefused: true }, { closed: true }, { ready: false }, { residence: 'inside' as const }])(
    "is not shown where neither the user's key nor the service's may be spent (%o)",
    (barred) => {
      const { container } = renderIn(
        'en',
        <IdeaCard
          mode={{ ...mode, ...barred }}
          ownKey={false}
          timeZone="Europe/Berlin"
          botLimit={1}
          sentenceLimit={500}
          botsUsed={0}
          allowance={ALLOWANCE}
        />
      )
      expect(container).toBeEmptyDOMElement()
    }
  )
})

describe('the proposal of a bot in Russian (I-94)', () => {
  const russian = { ...proposal, language: 'ru' as const }
  const routes = {
    'POST /api/bot-ideas': answered({ state: 'thinking' }),
    [`GET /api/bot-ideas/${IDEA_ID}`]: answered({ state: 'ready', proposal: russian }),
    'POST /api/bots': () => json({ ...richBot, id: BOT_ID }, 201)
  }

  it('offers to leave out media from Russia to a user from Ukraine, and sends it with the blocked sites', async () => {
    const asked = stubApi(routes)
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey
        timeZone="Europe/Uzhgorod"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
        onCreated={jest.fn()}
      />
    )
    await ask('Your bot, as proposed')

    fireEvent.click(screen.getByLabelText('Leave out media from Russia'))
    type('Blocked sites', 'spam.example\n.ru')
    press('Make the bot')

    await waitFor(() => {
      expect(asked.find(({ path }) => path === '/api/bots')).toMatchObject({
        body: { configuration: { sources: { leaveOutRussia: true, blocked: ['spam.example', '.ru'] } } }
      })
    })
  })

  it('offers it to nobody else, and refuses a blocked line that is no domain', async () => {
    const asked = stubApi(routes)
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
        onCreated={jest.fn()}
      />
    )
    await ask('Your bot, as proposed')
    expect(screen.queryByLabelText('Leave out media from Russia')).not.toBeInTheDocument()

    type('Blocked sites', 'ru')
    press('Make the bot')

    expect(screen.getByLabelText('Blocked sites')).toHaveAccessibleDescription(
      'Line 1 of the blocked sites is neither a domain such as example.com nor an ending such as .ru.'
    )
    expect(asked.find(({ path }) => path === '/api/bots')).toBeUndefined()
  })
})

describe('the parts of a proposal', () => {
  const routes = {
    'POST /api/bot-ideas': answered({ state: 'thinking' }),
    [`GET /api/bot-ideas/${IDEA_ID}`]: answered({ state: 'ready', proposal })
  }

  it('are each open to a change, and another language asks the model again', async () => {
    const asked = stubApi({ ...routes, 'POST /api/bots': () => json({ ...richBot, id: BOT_ID }, 201) })
    const made = jest.fn()
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
        onCreated={made}
      />
    )
    await ask('Your bot, as proposed')

    type('What it gathers', 'Bikes for children')
    type('Name of the topic', 'Sales')
    type('What it searches for', 'bike sale\nbike discount')
    type('Words of this topic', 'bike')
    type('Left out: Used', 'used\nrental')
    type('How far back a run looks', '48')
    press('Make the bot')

    await waitFor(() => {
      expect(made).toHaveBeenCalledWith(BOT_ID)
    })
    expect(asked.find(({ path }) => path === '/api/bots')).toMatchObject({
      body: {
        configuration: {
          description: 'Bikes for children',
          lookBackHours: 48,
          topics: [{ name: 'Sales' }],
          include: [{ words: ['bike'], queries: ['bike sale', 'bike discount'] }],
          exclude: [{ group: 'Used', words: ['used', 'rental'] }]
        }
      }
    })

    type('Language of the posts', 'uk')
    await waitFor(() => {
      expect(asked.filter(({ path }) => path === '/api/bot-ideas').at(-1)).toMatchObject({
        body: { sentence: 'bikes', language: 'uk' }
      })
    })
  })

  it('name the field that is left empty, and send nothing', async () => {
    const asked = stubApi(routes)
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
      />
    )
    await ask('Your bot, as proposed')

    type('Name', '')
    press('Make the bot')
    expect(screen.getByText('Fill in this field.')).toBeInTheDocument()
    expect(asked.some(({ path }) => path === '/api/bots')).toBe(false)
  })

  it('say that the plan allows no more bots', async () => {
    stubApi({ ...routes, 'POST /api/bots': () => refusal('bot_limit', 409) })
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
      />
    )
    await ask('Your bot, as proposed')

    press('Make the bot')
    expect(await screen.findByText(/Your plan allows|limit/i)).toBeInTheDocument()
  })

  it.each([
    [true, /searches the web too/, { wider: true }],
    [false, /Only the news is searched now/, {}]
  ])(
    'say before the run whether the web is searched too (%s), and what cannot be done well',
    async (wider, told, body) => {
      const caveat = 'A price that changes by the hour cannot be followed.'
      const asked = stubApi({
        'POST /api/bot-ideas': answered({ state: 'thinking' }),
        [`GET /api/bot-ideas/${IDEA_ID}`]: answered({ state: 'ready', proposal: { ...proposal, web: true, caveat } }),
        'POST /api/bots': () => json({ ...richBot, id: BOT_ID }, 201),
        [`POST /api/bots/${BOT_ID}/runs/test`]: () => json({ id: RUN_ID })
      })
      renderIn(
        'en',
        <IdeaCard
          mode={{ ...mode, wider }}
          ownKey={false}
          timeZone="Europe/Berlin"
          botLimit={1}
          sentenceLimit={500}
          botsUsed={0}
          allowance={ALLOWANCE}
          offersTest
        />
      )
      await ask(told)
      expect(screen.getByText(caveat)).toBeInTheDocument()

      press('Run a free test')
      await waitFor(() => {
        expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/bots/${BOT_ID}/runs/${RUN_ID}`)
      })
      expect(asked.at(-1)?.body).toMatchObject(body)
      expect(Object.keys(asked.at(-1)?.body as object)).toHaveLength(1 + Object.keys(body).length)
    }
  )

  it("leave the user on the bot's page where the test run does not start", async () => {
    stubApi({
      ...routes,
      'POST /api/bots': () => json({ ...richBot, id: BOT_ID }, 201),
      [`POST /api/bots/${BOT_ID}/runs/test`]: () => refusal('test_busy', 503)
    })
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey={false}
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
        offersTest
      />
    )
    await ask('Your bot, as proposed')

    press('Run a free test')
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/bots/${BOT_ID}`)
    })
  })
})

describe('a sentence with no answer', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('asks again while the model is asked, and after an answer that did not come', async () => {
    const replies = [
      answered({ state: 'thinking' }),
      () => Promise.reject(new TypeError('Failed to fetch')),
      answered({ state: 'ready', proposal })
    ]
    let polled = 0
    stubApi({
      'POST /api/bot-ideas': answered({ state: 'thinking' }),
      [`GET /api/bot-ideas/${IDEA_ID}`]: () => (replies[polled++] ?? answered({ state: 'thinking' }))()
    })
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
      />
    )
    type('What do you want to follow?', 'bikes')
    press('Propose a bot')
    await screen.findByText('Your bot, as proposed', undefined, { timeout: IDEA_POLL_MS * 6 })
  }, 15_000)

  it('says that the network gave none', async () => {
    stubApi({})
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
      />
    )
    await ask(/cannot be reached/)
  })

  it.each([
    ['the model is still asked', { [`GET /api/bot-ideas/${IDEA_ID}`]: answered({ state: 'thinking' }) }],
    ['the page gets nothing back', {}]
  ])('gives up after a while where %s', async (_, polled) => {
    stubApi({ 'POST /api/bot-ideas': answered({ state: 'thinking' }), ...polled })
    const start = Date.now()
    // The clock is past the whole wait at the first ask of the answer
    jest
      .spyOn(Date, 'now')
      .mockReturnValueOnce(start)
      .mockReturnValue(start + 600_000)
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey
        timeZone="Europe/Berlin"
        botLimit={1}
        sentenceLimit={500}
        botsUsed={0}
        allowance={ALLOWANCE}
      />
    )
    await ask(/No proposal came/)
  })
})

describe('the wider search after a test post', () => {
  it('runs the same bot with the web too, and goes to that run', async () => {
    const asked = stubApi({ [`POST /api/bots/${BOT_ID}/runs/test`]: () => json({ id: RUN_ID }) })
    renderIn('en', <WiderRunCard botId={BOT_ID} />)
    press('Run a wider test')

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/bots/${BOT_ID}/runs/${RUN_ID}`)
    })
    expect(asked[0]?.body).toMatchObject({ wider: true })
  })

  it('marks what the wider search alone found', () => {
    const item = { source: 'x', publishedAt: '2026-12-21T10:00:00.000Z', fate: 'kept' as const }
    renderIn(
      'en',
      <KeptCard
        kept={[
          { ...item, title: 'Shop', link: 'https://example.com/a', widerOnly: true },
          { ...item, title: 'News', link: 'https://example.com/b' }
        ]}
      />
    )
    expect(screen.getAllByText(/found by the wider search only/)).toHaveLength(1)
  })
})

describe('the draft of a proposal', () => {
  it('reads the lines back into the proposal, and drops a group left with no word', () => {
    const draft = draftOf(proposal)
    expect(proposalOfDraft(draft, proposal)).toEqual({ proposal })
    expect(proposalOfDraft({ ...draft, exclude: [{ group: 'Used', words: ' ' }] }, proposal)).toEqual({
      proposal: { ...proposal, exclude: [] }
    })
  })

  it('names the fields that are refused', () => {
    const draft = draftOf(proposal)
    const read = proposalOfDraft({ ...draft, name: '', topics: [{ name: 'x', queries: '', words: 'a' }] }, proposal)
    expect(read).toEqual({ invalid: ['name', 'topics.0.queries'] })
  })

  it('makes a bot of the topics, with no icon where there is none', () => {
    const { configuration } = botOfProposal({
      ...proposal,
      topics: [{ name: 'One', queries: ['q'], words: ['w'] }]
    })
    expect(configuration.topics).toEqual([{ id: 'topic-1', name: 'One', parts: [], fixedItems: [] }])
  })
})

describe('the longest sentence, a limit of the plan (I-227)', () => {
  const card = (sentenceLimit: number): void => {
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey
        timeZone="Europe/Berlin"
        botLimit={1}
        botsUsed={0}
        allowance={ALLOWANCE}
        sentenceLimit={sentenceLimit}
      />
    )
  }

  it('shows how many characters are used of how many, and has room for a long text', () => {
    card(500)
    expect(screen.getByLabelText('What do you want to follow?')).toHaveAttribute('rows', '5')
    expect(screen.getByLabelText('What do you want to follow?')).not.toHaveAttribute('maxlength')
    expect(screen.getByLabelText('What do you want to follow?')).toHaveAccessibleDescription(/Characters: 0 of 500/)

    type('What do you want to follow?', 'x'.repeat(120))

    expect(screen.getByLabelText('What do you want to follow?')).toHaveAccessibleDescription(/Characters: 120 of 500/)
  })

  it('sends a text of the limit as it is', async () => {
    const asked = stubApi({ 'POST /api/bot-ideas': answered({ state: 'thinking' }) })
    card(500)
    type('What do you want to follow?', 'x'.repeat(500))
    press('Propose a bot')

    await waitFor(() => {
      expect(asked.find(({ path }) => path === '/api/bot-ideas')).toMatchObject({
        body: { sentence: 'x'.repeat(500) }
      })
    })
  })

  it('tells a text over the limit and sends nothing, never cutting the text', () => {
    const asked = stubApi({ 'POST /api/bot-ideas': answered({ state: 'thinking' }) })
    card(500)
    type('What do you want to follow?', 'x'.repeat(503))

    expect(screen.getByLabelText('What do you want to follow?')).toHaveValue('x'.repeat(503))
    expect(screen.getByLabelText('What do you want to follow?')).toBeInvalid()
    expect(screen.getByText(/3 characters over the 500 that your plan allows/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Propose a bot' })).toBeDisabled()
    fireEvent.submit(screen.getByRole('button', { name: 'Propose a bot' }))
    expect(asked.find(({ path }) => path === '/api/bot-ideas')).toBeUndefined()

    type('What do you want to follow?', 'x'.repeat(500))
    expect(screen.getByRole('button', { name: 'Propose a bot' })).toBeEnabled()
  })

  it('takes a long text where the limit of the user is raised, to 4000', () => {
    card(4000)
    type('What do you want to follow?', 'x'.repeat(4000))

    expect(screen.getByLabelText('What do you want to follow?')).toHaveAccessibleDescription(/Characters: 4000 of 4000/)
    expect(screen.getByRole('button', { name: 'Propose a bot' })).toBeEnabled()
  })

  it('counts the characters that are sent, with no space around the text', () => {
    card(5)
    type('What do you want to follow?', '   abcde   ')

    expect(screen.getByRole('button', { name: 'Propose a bot' })).toBeEnabled()
  })

  it('tells the refusal of the API of a limit that fell in the meantime', async () => {
    stubApi({ 'POST /api/bot-ideas': () => refusal('sentence_limit') })
    card(500)
    type('What do you want to follow?', 'bikes')
    press('Propose a bot')

    expect(await screen.findByText(/Your plan allows a shorter sentence/)).toBeInTheDocument()
  })
})

describe('the suggestions left (I-237)', () => {
  const NOW = new Date('2026-12-29T10:00:00Z').getTime()
  const KYIV = 'Europe/Kyiv'
  const window = (left: number, rest: Partial<IdeaAllowance> = {}): IdeaAllowance => ({
    ...ALLOWANCE,
    left,
    resetsAt: '2026-12-29T15:20:00.000Z',
    ...rest
  })
  const card = (allowance: IdeaAllowance, botLimit: number | typeof UNLIMITED, botsUsed = 0): void => {
    renderIn(
      'en',
      <IdeaCard
        mode={mode}
        ownKey={false}
        timeZone={KYIV}
        botLimit={botLimit}
        botsUsed={botsUsed}
        allowance={allowance}
        sentenceLimit={500}
      />
    )
  }

  /** Only the date is faked: the page's polling and the testing library's waits go on by the real timers. */
  const at = (moment: number): void => {
    jest.useFakeTimers({
      now: moment,
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'requestIdleCallback',
        'cancelIdleCallback',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout'
      ]
    })
  }

  beforeEach(() => {
    at(NOW)
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('says how many are left, of how many, and when all are back in the time zone of the user, with the hours to it', () => {
    card(window(3), 20)
    expect(
      screen.getByText('AI suggestions: 3 of 10 left. All 10 are back today at 17:20 GMT+2, in 5 h 20 min.')
    ).toBeInTheDocument()
    expect(screen.getByText(/Each request counts, a question back and asking again included/)).toBeInTheDocument()
    type('What do you want to follow?', 'discounts on bikes')
    expect(screen.getByRole('button', { name: 'Propose a bot' })).not.toBeDisabled()
  })

  it('says tomorrow where the reset falls on the next day of the user', () => {
    at(new Date('2026-12-29T20:00:00Z').getTime())
    card(window(1, { resetsAt: '2026-12-30T01:10:00.000Z' }), UNLIMITED)
    expect(screen.getByText(/All 10 are back tomorrow at 03:10 GMT\+2, in 5 h 10 min\./)).toBeInTheDocument()
  })

  it('says only the hours or only the minutes where the other is none', () => {
    card(window(2, { resetsAt: '2026-12-29T12:00:00.000Z' }), 20)
    expect(screen.getByText(/in 2 h\./)).toBeInTheDocument()
  })

  it('says before the first request that all are left, for 24 hours from the first one', () => {
    card(window(10, { resetsAt: null }), UNLIMITED)
    expect(screen.getByText('AI suggestions: 10 of 10 left, for 24 hours from the first one.')).toBeInTheDocument()
  })

  it.each([
    ['as many bots left as suggestions', 5, 2, 3],
    ['fewer bots left than suggestions', 2, 0, 5]
  ])('is not there with %s: the bots end first', (_name, botLimit, botsUsed, left) => {
    card(window(left), botLimit, botsUsed)
    expect(screen.queryByText(/AI suggestions/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Propose a bot' })).toBeInTheDocument()
  })

  it('is right after each press, with no reload', async () => {
    const asked = stubApi({
      'POST /api/bot-ideas': answered({ state: 'thinking' }),
      [`GET /api/bot-ideas/${IDEA_ID}`]: answered({ state: 'failed' }),
      'GET /api/bot-ideas/allowance': () => json(window(2))
    })
    card(window(3), UNLIMITED)
    expect(screen.getByText(/3 of 10 left/)).toBeInTheDocument()
    type('What do you want to follow?', 'discounts on bikes')
    press('Propose a bot')
    await screen.findByText(/2 of 10 left/)
    expect(asked.map(({ method, path }) => `${method} ${path}`)).toContain('GET /api/bot-ideas/allowance')
  })

  it('moves the hours to the reset with the clock, by the minute', () => {
    jest.useRealTimers()
    jest.useFakeTimers({ now: NOW })
    card(window(3), 20)
    expect(screen.getByText(/in 5 h 20 min/)).toBeInTheDocument()
    act(() => {
      jest.advanceTimersByTime(60 * 60_000)
    })
    expect(screen.getByText(/in 4 h 20 min/)).toBeInTheDocument()
  })

  it('is made on the server by the time of its reading, so that the page and its hydration say the same', () => {
    jest.useRealTimers()
    const page = renderToString(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <IdeaCard
          mode={mode}
          ownKey={false}
          timeZone={KYIV}
          botLimit={20}
          botsUsed={0}
          allowance={window(3)}
          sentenceLimit={500}
        />
      </NextIntlClientProvider>
    )
    // The reading of 10:00 and the reset at 15:20: 5 h 20 min, whatever the clock of the server is
    expect(page).toContain('in 5 h 20 min')
  })

  it('stays as it was where the reading of it fails', async () => {
    stubApi({
      'POST /api/bot-ideas': answered({ state: 'thinking' }),
      [`GET /api/bot-ideas/${IDEA_ID}`]: answered({ state: 'failed' }),
      'GET /api/bot-ideas/allowance': () => json({ code: 'internal', message: 'No' }, 500)
    })
    card(window(3), UNLIMITED)
    await ask(/No proposal came/)
    expect(screen.getByText(/3 of 10 left/)).toBeInTheDocument()
  })

  it('is read again after a request that the API refused, which counts too', async () => {
    stubApi({
      'POST /api/bot-ideas': () => refusal('ideas_used', 429),
      'GET /api/bot-ideas/allowance': () => json(window(0))
    })
    card(window(1), UNLIMITED)
    type('What do you want to follow?', 'discounts on bikes')
    press('Propose a bot')
    await screen.findByText('No AI suggestions left.')
  })

  it('keeps what was typed and cannot be pressed where none are left, and says when they are back and the way to a bot by hand', () => {
    card(window(0), UNLIMITED)
    type('What do you want to follow?', 'discounts on bikes')
    expect(screen.getByLabelText('What do you want to follow?')).toHaveValue('discounts on bikes')
    expect(screen.getByRole('button', { name: 'Propose a bot' })).toBeDisabled()
    expect(screen.getByText('No AI suggestions left.')).toBeInTheDocument()
    expect(screen.getByText('All 10 are back today at 17:20 GMT+2, in 5 h 20 min.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Make a bot by hand' })).toHaveAttribute('href', '#new-bot')
    expect(screen.queryByText(/AI suggestions: /)).not.toBeInTheDocument()
  })

  it('offers no way to a bot by hand where no more bots may be made', () => {
    card(window(0), 2, 2)
    expect(screen.getByText('No AI suggestions left.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Make a bot by hand' })).not.toBeInTheDocument()
  })

  it("says before the press that the service's own are used up, and tells no number of them", () => {
    card(window(10, { resetsAt: null, serviceUsedUp: true }), UNLIMITED)
    expect(screen.getByText('No AI suggestions are available for now.')).toBeInTheDocument()
    expect(screen.getByText('A key of Gemini of your own opens them.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add your own key' })).toHaveAttribute('href', '/en/app/keys')
    expect(screen.getByRole('link', { name: 'Make a bot by hand' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Propose a bot' })).toBeDisabled()
    expect(document.body.textContent).not.toMatch(/\b60\b/)
  })

  it('cannot be asked again by a question back or a language where none are left', async () => {
    stubApi({
      'POST /api/bot-ideas': answered({ state: 'thinking' }),
      [`GET /api/bot-ideas/${IDEA_ID}`]: answered({
        state: 'question',
        question: { text: 'What should it follow?', examples: ['news of space'] }
      }),
      'GET /api/bot-ideas/allowance': () => json(window(0))
    })
    card(window(1), UNLIMITED)
    await ask('What should it follow?', 'hello there')
    await screen.findByText('No AI suggestions left.')
    expect(screen.getByRole('button', { name: 'news of space' })).toBeDisabled()
    expect(screen.getByLabelText('What do you want to follow?')).toHaveValue('hello there')
  })

  it.each([['uk'], ['ru'], ['fr'], ['de'], ['pl']] as const)('is written in %s', (language) => {
    renderIn(
      language,
      <IdeaCard
        mode={mode}
        ownKey={false}
        timeZone={KYIV}
        botLimit={UNLIMITED}
        botsUsed={0}
        allowance={window(3)}
        sentenceLimit={500}
      />
    )
    const note = messages[language].Idea.allowance
    expect(note.left).not.toBe(messages.en.Idea.allowance.left)
    expect(screen.getByText(new RegExp(note.eachCounts.slice(0, 12)))).toBeInTheDocument()
    expect(document.body.textContent).toMatch(/17:20 (GMT|UTC)\+2/)
  })
})
