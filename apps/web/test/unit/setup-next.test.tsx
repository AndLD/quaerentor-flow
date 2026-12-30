import type { Bot, BotConfiguration, TestMode } from '@quaerentor/contracts'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { NextStepCard } from '../../src/components/bots/test/next-step-card'
import { canTestAgain } from '../../src/components/bots/test/quick-change-form'
import { quickDraftOf, quickTopicsOf, withQuick } from '../../src/lib/bots/quick-draft'
import { bingNewsSourceOf, googleNewsSourceOf } from '../../src/lib/bots/default-sources'
import { createApiClient } from '../../src/lib/api/client'
import { startTestRun } from '../../src/lib/bots/start-test'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }
jest.mock('next/navigation', () => ({ usePathname: () => '/en/app', useRouter: () => mockRouter }))

const SAVE = `PUT /api/bots/${BOT_ID}`
const START = `POST /api/bots/${BOT_ID}/runs/test`
const MARK = 'POST /api/test-mode/setup-marks'

const mode: TestMode = {
  residence: 'outside',
  regionRefused: false,
  wider: false,
  ready: true,
  left: 4,
  leftToday: 2,
  waiting: false,
  closed: false,
  serviceKeys: false
}

/** A bot as the first setup makes it: one topic with no parts, the news in English, nothing left out. */
const made: Bot = {
  ...richBot,
  configuration: {
    ...richBot.configuration,
    language: 'en',
    itemLimit: 30,
    topics: [{ id: 'topic-1', name: 'Space', parts: [], fixedItems: [] }],
    include: [{ topicId: 'topic-1', words: ['rocket'], queries: ['rocket launch'] }],
    exclude: [],
    sources: { ...richBot.configuration.sources, sources: [googleNewsSourceOf('en')] },
    destinations: []
  }
}

const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('the short form of a bot’s settings', () => {
  it('shows a topic with no parts, and one group for the words to leave out where there is none', () => {
    const draft = quickDraftOf(made.configuration, 'Not wanted')

    expect(quickTopicsOf(draft).map(({ name }) => name)).toEqual(['Space'])
    expect(draft.criteria.groups).toEqual([expect.objectContaining({ group: 'Not wanted', words: '' })])
    expect(draft.itemLimit).toBe('30')
  })

  it('keeps the groups a bot has, and leaves its topics in parts to all the settings', () => {
    const draft = quickDraftOf(richBot.configuration, 'Not wanted')

    expect(draft.criteria.groups.map(({ group }) => group)).toEqual(richBot.configuration.exclude.map((g) => g.group))
    expect(quickTopicsOf(draft).every(({ inParts }) => !inParts)).toBe(true)
  })

  it('saves what is changed, drops an empty group and moves the news to the new language', () => {
    const draft = quickDraftOf(made.configuration, 'Not wanted')
    const { configuration, problems } = withQuick(made.configuration, { ...draft, language: 'uk', itemLimit: '5' })

    expect(problems).toEqual({})
    expect(configuration).toMatchObject({ language: 'uk', itemLimit: 5, exclude: [] })
    expect(configuration.sources.sources[0]).toEqual(expect.objectContaining(googleNewsSourceOf('uk')))
  })

  it('leaves a source of the news that the user set otherwise as it is', () => {
    const own: BotConfiguration = {
      ...made.configuration,
      sources: {
        ...made.configuration.sources,
        sources: [{ ...googleNewsSourceOf('uk') }]
      }
    }
    const { configuration } = withQuick(own, { ...quickDraftOf(own, 'x'), language: 'en' })

    expect(configuration.sources.sources[0]).toEqual(expect.objectContaining(googleNewsSourceOf('uk')))
  })

  it('moves the market of Bing News with the language, as the edition of Google News, and leaves a market that the user set otherwise', () => {
    const withBing = (language: 'uk' | 'en', market?: string): BotConfiguration => ({
      ...made.configuration,
      language,
      sources: {
        ...made.configuration.sources,
        sources: [{ ...googleNewsSourceOf(language) }, { ...bingNewsSourceOf(language), ...(market && { market }) }]
      }
    })

    const moved = withQuick(withBing('en'), { ...quickDraftOf(withBing('en'), 'x'), language: 'de' }).configuration
    expect(moved.sources.sources[1]).toEqual(expect.objectContaining({ kind: 'bing-news-rss', market: 'de-DE' }))
    expect(moved.sources.sources[0]).toEqual(expect.objectContaining(googleNewsSourceOf('de')))

    const own = withBing('en', 'en-GB')
    const kept = withQuick(own, { ...quickDraftOf(own, 'x'), language: 'de' }).configuration
    expect(kept.sources.sources[1]).toEqual(expect.objectContaining({ market: 'en-GB' }))
  })

  it.each([
    [{ closed: true }, false],
    [{ regionRefused: true }, false],
    [{ ready: false }, false],
    [{ leftToday: 0 }, false],
    [{ serviceOpensAt: '2026-12-13T00:00:00.000Z' }, false],
    [{}, true]
  ])('says whether another run can be made: %j', (over, expected) => {
    expect(canTestAgain({ ...mode, ...over })).toBe(expected)
  })
})

describe('the start of a test run', () => {
  it('asks for the web search only where told to', async () => {
    const asked = stubApi({ [START]: () => json({ id: 'r2' }) })

    await startTestRun(createApiClient(), BOT_ID)
    await startTestRun(createApiClient(), BOT_ID, true)

    expect(asked.map(({ body }) => (body as { wider?: boolean }).wider)).toEqual([undefined, true])
  })
})

describe('what is next after a test post', () => {
  const card = (over: { mode?: Partial<TestMode>; empty?: boolean; bot?: Bot } = {}): ReturnType<typeof renderIn> =>
    renderIn('en', <NextStepCard bot={over.bot ?? made} mode={{ ...mode, ...over.mode }} empty={over.empty ?? false} />)

  it('asks whether the post is what is needed, and opens the change on a press', () => {
    card()

    expect(screen.getByRole('region', { name: 'Is this what you need?' })).toBeInTheDocument()
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    press('Change it and try again')
    expect(screen.getByRole('form', { name: 'Change and try again' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All the settings of the bot' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}`
    )
  })

  it('leads to the channels of the bot, where its digest is switched on', () => {
    card()

    press('Keep it going to my private chat')

    expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/bots/${BOT_ID}/channels`)
  })

  it('opens the change at once for a run with no post', () => {
    card({ empty: true })

    expect(screen.getByRole('region', { name: 'Nothing to show yet' })).toBeInTheDocument()
    expect(screen.getByText('Test runs left: 4, today: 2.')).toBeInTheDocument()
  })

  it('saves the changes, runs a new test and shows it', async () => {
    const asked = stubApi({
      [SAVE]: () => json({ ...made, version: made.version + 1 }),
      [START]: () => json({ id: 'r2' }),
      [MARK]: () => json({ marked: true })
    })
    card({ empty: true })
    type('Name of the topic', 'Rockets')
    type('What to search for', 'new rocket')
    type('Words to keep', 'orbit')
    type('Leave out: Not wanted', 'crash')
    fireEvent.change(screen.getByLabelText('Language of the post'), { target: { value: 'uk' } })
    type('How many items at most', '7')

    press('Save and try again')

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/bots/${BOT_ID}/runs/r2`)
    })
    expect(asked.find(({ method }) => method === 'PUT')?.body).toMatchObject({
      configuration: {
        language: 'uk',
        itemLimit: 7,
        topics: [expect.objectContaining({ name: 'Rockets' })],
        include: [expect.objectContaining({ words: ['orbit'], queries: ['new rocket'] })],
        exclude: [{ group: 'Not wanted', words: ['crash'] }]
      }
    })
    expect(asked).toContainEqual(expect.objectContaining({ body: { step: 'changed-and-retried' } }))
  })

  it('changes one topic and one group of several, and leaves the others', async () => {
    const two: Bot = {
      ...made,
      configuration: {
        ...made.configuration,
        topics: [...made.configuration.topics, { id: 'topic-2', name: 'Moon', parts: [], fixedItems: [] }],
        include: [...made.configuration.include, { topicId: 'topic-2', words: ['moon'], queries: ['moon base'] }],
        exclude: [
          { group: 'war', words: ['war'] },
          { group: 'ads', words: ['sale'] }
        ]
      }
    }
    const asked = stubApi({ [SAVE]: () => json(two), [START]: () => json({ id: 'r2' }), [MARK]: () => json({}) })
    card({ empty: true, bot: two })
    fireEvent.change(screen.getAllByLabelText('Name of the topic')[1] as HTMLElement, { target: { value: 'Mars' } })
    type('Leave out: ads', 'advert')

    press('Save and try again')

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalled()
    })
    expect(asked.find(({ method }) => method === 'PUT')?.body).toMatchObject({
      configuration: {
        topics: [{ name: 'Space' }, { name: 'Mars' }],
        exclude: [
          { group: 'war', words: ['war'] },
          { group: 'ads', words: ['advert'] }
        ]
      }
    })
  })

  it('says what to fix before saving', () => {
    const asked = stubApi({})
    card({ empty: true })
    type('What to search for', '')
    type('How many items at most', 'many')

    press('Save and try again')

    expect(screen.getAllByText('Check this field.')).toHaveLength(2)
    expect(asked).toHaveLength(0)
  })

  it('says that the run did not start after saving', async () => {
    stubApi({
      [SAVE]: () => json(made),
      [START]: () => refusal('validation_failed', 400),
      [MARK]: () => json({ marked: true })
    })
    card({ empty: true })

    press('Save and try again')

    expect(await screen.findByRole('alert')).toHaveTextContent('the test run did not start')
  })

  it('tells a refused save and lets the user try again', async () => {
    stubApi({ [SAVE]: () => refusal('validation_failed', 400) })
    card({ empty: true })

    press('Save and try again')

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save and try again' })).toBeEnabled()
    })
  })

  it('shows the problem of each field of a topic and of a group that is cleared', () => {
    const asked = stubApi({})
    card({ empty: true })
    type('Name of the topic', '')
    type('Words to keep', '')

    press('Save and try again')

    expect(screen.getAllByText('Check this field.')).toHaveLength(2)
    expect(asked).toHaveLength(0)
  })

  it('takes an item limit out of the range as a problem', () => {
    const asked = stubApi({})
    card({ empty: true })
    for (const limit of ['0', '100000', '2.5']) {
      type('How many items at most', limit)
      press('Save and try again')
      expect(screen.getByText('Check this field.')).toBeInTheDocument()
    }
    expect(asked).toHaveLength(0)
  })

  it('offers no new run where none can be made, and keeps the settings', () => {
    card({ empty: true, mode: { leftToday: 0 } })

    expect(screen.queryByRole('button', { name: 'Save and try again' })).not.toBeInTheDocument()
    expect(screen.getByText(/No test run can be made now/)).toBeInTheDocument()
  })

  it('ends the setup and goes on to real work', async () => {
    const asked = stubApi({ 'PATCH /api/account': () => json({}), [MARK]: () => json({ marked: true }) })
    card()

    await act(async () => {
      press('Prepare it for real work')
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/welcome?step=where&bot=${BOT_ID}`)
    })
    expect(asked).toContainEqual(expect.objectContaining({ body: { onboardingDone: true } }))
    expect(asked).toContainEqual(expect.objectContaining({ body: { step: 'real-work-chosen' } }))
  })
})
