import { act, type BoundFunctions, fireEvent, type queries, screen, waitFor, within } from '@testing-library/react'
import { withDigest } from '../../src/lib/bots/digest'
import { PostForm } from '../../src/components/bots/post/post-form'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const SAVE = `PUT /api/bots/${BOT_ID}`
const PREVIEW = 'POST /api/post-previews'
const group = (name: string): BoundFunctions<typeof queries> => within(screen.getByRole('group', { name }))
const type = (field: HTMLElement, value: string): void => {
  fireEvent.change(field, { target: { value } })
}
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const textMessage =
  (body: string): (() => Response) =>
  () =>
    json({ messages: [{ kind: 'text', body }] })
/** Lets the typing rest, so that a preview is asked for and shown. */
const rest = async (): Promise<void> => {
  await act(() => jest.advanceTimersByTimeAsync(500))
}

beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

describe('the template of a digest', () => {
  it('is chosen and titled by the name of the private chat, and not by its marker', () => {
    stubApi({ [PREVIEW]: textMessage('<b>NEWS</b>') })
    const bot = { ...richBot, configuration: withDigest(richBot.configuration, 'en') }
    renderIn('en', <PostForm bot={bot} timeZone="Europe/Berlin" />)

    expect(screen.getByRole('option', { name: 'Your private chat' })).toBeInTheDocument()
    expect(screen.queryByText('private-chat')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Channel'), { target: { value: bot.configuration.destinations.at(-1)?.id } })
    expect(screen.getByRole('region', { name: 'Template of Your private chat' })).toBeInTheDocument()
  })
})

describe('the preview of a post', () => {
  it('is asked for once the typing rests, with what is not saved yet', async () => {
    const asked = stubApi({ [PREVIEW]: textMessage('<b>NEWS</b>') })
    renderIn('en', <PostForm bot={richBot} timeZone="Europe/Berlin" />)
    expect(screen.getByText('Preparing the preview…')).toBeInTheDocument()

    type(group('Header').getByLabelText('Text'), 'Ne')
    type(group('Header').getByLabelText('Text'), 'News')
    await rest()

    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ body: { timeZone: 'Europe/Kyiv', template: { header: { text: 'News' } } } })
    expect(screen.getByText('NEWS').tagName).toBe('B')
  })

  it('shows every format of a post as elements, and no other HTML', async () => {
    const body = [
      '<b>Energy</b>',
      '<blockquote expandable>▪️ <u>1 January</u> <code>10</code> · <a href="https://example.com/">example.com</a></blockquote>',
      '<i>More</i>',
      '<tg-spoiler>Take care</tg-spoiler> &lt;b&gt; <a>no address</a><img src="x" alt="bad">'
    ].join('\n')
    stubApi({
      [PREVIEW]: () =>
        json({
          messages: [
            { kind: 'photo', body: 'https://example.com/a.jpg' },
            { kind: 'text', body }
          ]
        })
    })
    renderIn('en', <PostForm bot={richBot} timeZone="Europe/Berlin" />)
    await rest()

    const preview = within(screen.getByRole('region', { name: 'Preview' }))
    expect(preview.getByText('Photo: https://example.com/a.jpg')).toBeInTheDocument()
    expect(preview.getByRole('link', { name: 'example.com' })).toHaveAttribute('href', 'https://example.com/')
    expect(preview.getByText('1 January').tagName).toBe('U')
    expect(preview.getByText('10').tagName).toBe('CODE')
    expect(preview.getByText('More').tagName).toBe('I')
    expect(preview.getByText('Take care')).toBeInTheDocument()
    expect(preview.getByText(/<b>/)).toBeInTheDocument()
    expect(preview.getByText('no address')).not.toHaveAttribute('href')
    expect(preview.queryByRole('img')).not.toBeInTheDocument()
  })

  it('keeps the last post when the template is refused or the API gives no answer', async () => {
    let answer = textMessage('The last good one')
    const asked = stubApi({ [PREVIEW]: () => answer() })
    renderIn('en', <PostForm bot={richBot} timeZone="Europe/Berlin" />)
    await rest()
    const header = group('Header').getByLabelText('Text')

    type(header, '{nothing}')
    await rest()
    expect(screen.getByText(/^This template cannot be shown as it is/)).toBeInTheDocument()
    expect(screen.getByText('The last good one')).toBeInTheDocument()
    expect(asked).toHaveLength(1)

    answer = () => refusal('validation_failed', 400)
    type(header, 'Too long')
    await rest()
    expect(asked).toHaveLength(2)
    expect(screen.getByText(/^This template cannot be shown as it is/)).toBeInTheDocument()

    answer = () => refusal('internal', 500)
    type(header, 'Down')
    await rest()
    expect(screen.getByText('The preview is not available now.')).toBeInTheDocument()

    answer = () => {
      throw new TypeError('Failed to fetch')
    }
    type(header, 'Offline')
    await rest()
    expect(screen.getByText('The preview is not available now.')).toBeInTheDocument()
  })

  it('does not show the answer to a template that was changed meanwhile', async () => {
    const answers: ((response: Response) => void)[] = []
    stubApi({ [PREVIEW]: () => new Promise<Response>((resolve) => answers.push(resolve)) })
    renderIn('en', <PostForm bot={richBot} timeZone="Europe/Berlin" />)
    await rest()
    type(group('Header').getByLabelText('Text'), 'Newer')
    await rest()

    answers[1]?.(textMessage('The newer one')())
    await rest()
    answers[0]?.(textMessage('The older one')())
    await rest()

    expect(screen.getByText('The newer one')).toBeInTheDocument()
    expect(screen.queryByText('The older one')).not.toBeInTheDocument()
  })
})

describe('the form of a post', () => {
  it('saves the language, the topics and the lines of the template', async () => {
    const asked = stubApi({ [SAVE]: () => json({ ...richBot, version: 4 }), [PREVIEW]: textMessage('x') })
    renderIn('en', <PostForm bot={richBot} timeZone="Europe/Berlin" />)

    type(screen.getByLabelText('Language of the posts'), 'en')
    type(group('Energy').getByLabelText('Icon'), '🔥')
    type(group('Energy').getByLabelText('Note'), 'and heat')
    type(group('Line under the header').getByLabelText('Text'), '')
    type(group('Header').getByLabelText('Text'), 'All news')
    type(group('Item').getByLabelText('Text'), '{title}')
    type(group('Heading of a topic').getByLabelText('Style'), 'italic')
    fireEvent.click(group('Heading of a topic').getByLabelText('In capital letters'))
    type(group('Item').getByLabelText('What links to the item'), 'title')
    type(group('Item').getByLabelText('Emoji of an item'), '•')
    type(group('Footer line 1').getByLabelText('What to ask the language model'), 'A joke')
    type(group('Footer line 1').getByLabelText('Text when the model gives none'), 'Ha')
    type(group('Footer line 1').getByLabelText('Longest text, in characters'), '100')
    press('Remove footer line 2')
    press('Add a footer line')
    type(group('Footer line 2').getByLabelText('Text'), '#changed')
    expect(group('Footer line 2').queryByLabelText('What to ask the language model')).not.toBeInTheDocument()
    type(screen.getByLabelText('Its address'), 'https://example.com/b.mp4')
    type(screen.getByLabelText('Photo or video before the text'), 'video')
    press('Save')

    await waitFor(() => {
      expect(asked.some(({ method }) => method === 'PUT')).toBe(true)
    })
    const saved = asked.find(({ method }) => method === 'PUT')
    expect(saved).toMatchObject({
      body: {
        version: 3,
        configuration: {
          language: 'en',
          topics: [{ icon: '🔥', note: 'and heat' }, {}, {}],
          destinations: [
            {
              template: {
                topic: { style: 'italic', upperCase: true },
                item: { linked: 'title', emoji: '•' },
                footer: [{ prompt: 'A joke', fallback: 'Ha', maxLength: 100 }, { text: '#changed' }],
                media: { kind: 'video', url: 'https://example.com/b.mp4' }
              }
            },
            {}
          ]
        }
      }
    })
    expect(await screen.findByText('Saved. The next run uses it.')).toBeInTheDocument()
  })

  it('edits the template of the channel chosen, and goes to the one with a wrong line', () => {
    const asked = stubApi({})
    renderIn('uk', <PostForm bot={richBot} timeZone="Europe/Berlin" />)
    const channel = screen.getByLabelText('Канал')

    type(channel, 'second')
    expect(screen.getByRole('region', { name: 'Шаблон для @second_channel' })).toBeInTheDocument()
    type(group('Заголовок').getByLabelText('Текст'), ' ')
    type(channel, 'main')
    press('Зберегти')

    expect(channel).toHaveValue('second')
    expect(group('Заголовок').getByLabelText('Текст')).toHaveAccessibleDescription('Введіть текст.')
    expect(asked).toEqual([])
    press('Зберегти')
    expect(channel).toHaveValue('second')
  })

  it('saves the most items and the notes on the language, which only a bot in Ukrainian has', async () => {
    const asked = stubApi({ [SAVE]: () => json(richBot), [PREVIEW]: textMessage('x') })
    renderIn('en', <PostForm bot={richBot} timeZone="Europe/Berlin" />)
    const limit = screen.getByLabelText('Items in one post, at most')

    type(limit, '301')
    press('Save')
    expect(limit).toHaveAccessibleDescription('Enter a whole number from 1 to 300.')

    type(limit, '7')
    type(screen.getByLabelText('Notes on the language'), 'Plain words\nNo calques')
    press('Save')
    await act(() => jest.advanceTimersByTimeAsync(0))
    expect(asked.filter(({ method }) => method === 'PUT')).toMatchObject([
      { body: { configuration: { itemLimit: 7, languageNotes: ['Plain words', 'No calques'] } } }
    ])

    type(screen.getByLabelText('Language of the posts'), 'en')
    expect(screen.queryByLabelText('Notes on the language')).not.toBeInTheDocument()
  })

  it('saves the limit of a topic, empty by default, and says what the contract refuses (I-189)', async () => {
    const asked = stubApi({ [SAVE]: () => json(richBot), [PREVIEW]: textMessage('x') })
    renderIn('en', <PostForm bot={richBot} timeZone="Europe/Berlin" />)
    const limit = group('Energy').getByLabelText('Items of this topic in one post, at most')

    expect(limit).toHaveValue('')
    type(limit, '301')
    press('Save')
    expect(limit).toHaveAccessibleDescription('Enter a whole number from 1 to 300.')
    expect(asked.filter(({ method }) => method === 'PUT')).toEqual([])

    type(limit, '3')
    press('Save')
    await act(() => jest.advanceTimersByTimeAsync(0))
    const [saved] = asked.filter(({ method }) => method === 'PUT')
    const topics = (saved?.body as { configuration: { topics: Record<string, unknown>[] } }).configuration.topics
    expect(topics.map((topic) => topic['itemLimit'])).toEqual([3, undefined, undefined])
    expect(topics.slice(1).map((topic) => 'itemLimit' in topic)).toEqual([false, false])
  })

  it('says that a bot with no channel has no template, and shows no preview', () => {
    const bot = { ...richBot, configuration: { ...richBot.configuration, destinations: [] } }
    renderIn('en', <PostForm bot={bot} timeZone="Europe/Berlin" />)

    expect(screen.getByRole('region', { name: 'No channel yet' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Preview' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Language of the posts')).toHaveValue('uk')
  })
})

describe('the caution on the language of a template', () => {
  const english = {
    ...richBot,
    configuration: {
      ...richBot.configuration,
      language: 'en' as const,
      // One channel: the question is about every channel's template, the fields show one
      destinations: richBot.configuration.destinations.slice(0, 1).map((destination) => ({
        ...destination,
        template: {
          ...destination.template,
          header: { text: '📰 The news of {date}', style: 'bold' as const },
          summary: { text: '⚠️ In short:', style: 'bold' as const },
          footer: [{ text: 'Our own words', style: 'plain' as const }]
        }
      }))
    }
  }

  it('stands under the field that looks to be in another language, and stops no save', async () => {
    const asked = stubApi({ [SAVE]: () => json({ ...english, version: 4 }), [PREVIEW]: textMessage('x') })
    renderIn('en', <PostForm bot={english} timeZone="Europe/Berlin" />)
    expect(screen.getAllByText(/Write these texts in English/).length).toBeGreaterThan(0)

    type(group('Header').getByLabelText('Text'), '📰 Події тижня {date}')

    expect(group('Header').getByLabelText('Text')).toHaveAccessibleDescription(
      /This looks Ukrainian, and the bot writes in English\./
    )
    press('Save')
    await waitFor(() => {
      expect(asked.some(({ method }) => method === 'PUT')).toBe(true)
    })
  })

  it('puts the texts the service gave into the new language after a question, and leaves the user’s', () => {
    stubApi({ [PREVIEW]: textMessage('x') })
    renderIn('en', <PostForm bot={english} timeZone="Europe/Berlin" />)

    fireEvent.change(screen.getByLabelText('Language of the posts'), { target: { value: 'uk' } })
    expect(screen.getByRole('status')).toHaveTextContent('Put them into Ukrainian too?')
    press('Change them')

    expect(group('Header').getByLabelText('Text')).toHaveValue('📰 Головне за {date}')
    expect(group('Label of the summary').getByLabelText('Text')).toHaveValue('⚠️ Коротко:')
    expect(group('Footer line 1').getByLabelText('Text')).toHaveValue('Our own words')
    expect(group('Footer line 1').getByLabelText('Text')).toHaveAccessibleDescription(/This looks English/)
    expect(screen.queryByRole('button', { name: 'Change them' })).not.toBeInTheDocument()
  })

  it('keeps the texts when the user says so, and asks nothing of a template the user wrote', () => {
    stubApi({ [PREVIEW]: textMessage('x') })
    renderIn('en', <PostForm bot={english} timeZone="Europe/Berlin" />)
    const language = screen.getByLabelText('Language of the posts')

    fireEvent.change(language, { target: { value: 'uk' } })
    press('Keep them as they are')
    expect(group('Header').getByLabelText('Text')).toHaveValue('📰 The news of {date}')

    type(group('Header').getByLabelText('Text'), 'Mine')
    type(group('Label of the summary').getByLabelText('Text'), 'Mine too')
    fireEvent.change(language, { target: { value: 'en' } })
    fireEvent.change(language, { target: { value: 'uk' } })
    expect(screen.queryByRole('button', { name: 'Change them' })).not.toBeInTheDocument()
  })
})
