import { type BoundFunctions, fireEvent, type queries, screen, waitFor, within } from '@testing-library/react'
import type { JSX } from 'react'
import { CriteriaForm } from '../../src/components/bots/criteria/criteria-form'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const ROUTE = `PUT /api/bots/${BOT_ID}`
const group = (name: string): BoundFunctions<typeof queries> => within(screen.getByRole('group', { name }))
const type = (field: HTMLElement, value: string): void => {
  fireEvent.change(field, { target: { value } })
}
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const form = (props: { topicLimit?: number | 'unlimited'; hasTavilyKey?: boolean } = {}): JSX.Element => (
  <CriteriaForm bot={richBot} topicLimit={10} hasTavilyKey {...props} />
)

describe('the form of the search criteria', () => {
  it('saves the changed criteria over the version it read, then over the version it saved', async () => {
    const saved = { ...richBot, version: 4 }
    const asked = stubApi({ [ROUTE]: () => json(saved) })
    renderIn('en', form())

    type(group('Topic 1').getByLabelText('Search queries'), 'power cuts\nenergy prices')
    press('Save')

    expect(await screen.findByRole('status')).toHaveTextContent('Saved. The next run uses it.')
    expect(asked[0]).toMatchObject({
      body: {
        version: 3,
        configuration: { include: [{ topicId: 'energy', queries: ['power cuts', 'energy prices'] }, {}, {}, {}] }
      }
    })
    expect(asked[0]?.body).not.toHaveProperty('name')
    expect(mockRouter.refresh).toHaveBeenCalled()

    type(screen.getByLabelText('What the bot gathers'), 'Energy only')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    press('Save')
    await waitFor(() => {
      expect(asked[1]).toMatchObject({ body: { version: 4, configuration: { description: 'Energy only' } } })
    })
  })

  it('cautions under a name of a topic or of a part that looks to be in another language than the posts', () => {
    stubApi({})
    renderIn('en', form())

    type(group('Topic 1').getByLabelText('Topic name'), 'Главные объявления')
    type(within(group('Topic 2').getByRole('group', { name: 'Part 1' })).getByLabelText('Part name'), 'Daily digest')

    expect(group('Topic 1').getByLabelText('Topic name')).toHaveAccessibleDescription(
      'This looks Russian, and the bot writes in Ukrainian.'
    )
    expect(
      within(group('Topic 2').getByRole('group', { name: 'Part 1' })).getByLabelText('Part name')
    ).toHaveAccessibleDescription('This looks English, and the bot writes in Ukrainian.')
  })

  it('adds a topic, splits it, and removes a part and a topic', async () => {
    const asked = stubApi({ [ROUTE]: () => json(richBot) })
    renderIn('en', form())

    press('Add a topic')
    const added = group('Topic 4')
    type(added.getByLabelText('Topic name'), 'Sport')
    type(added.getByLabelText('Words that include'), 'football')
    type(added.getByLabelText('Search queries'), 'football results')
    fireEvent.click(added.getByRole('button', { name: 'Split into parts' }))
    type(within(added.getByRole('group', { name: 'Part 1' })).getByLabelText('Part name'), 'Home')
    fireEvent.click(added.getByRole('button', { name: 'Add a part' }))
    fireEvent.click(added.getByRole('button', { name: 'Remove part 3' }))
    fireEvent.click(added.getByRole('button', { name: 'Remove part 2' }))
    expect(group('Topic 3').queryByRole('button', { name: 'Split into parts' })).not.toBeInTheDocument()
    press('Remove topic 1')
    press('Save')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({
      body: {
        configuration: {
          topics: [{ id: 'local' }, { id: 'economy' }, { name: 'Sport', parts: [] }],
          include: [{}, {}, {}, { words: ['football'], queries: ['football results'] }]
        }
      }
    })
  })

  it('adds and removes an excluding group, and switches the sources and the sites', async () => {
    const asked = stubApi({ [ROUTE]: () => json(richBot) })
    renderIn('en', form())

    press('Add a group')
    type(group('Group 2').getByLabelText('Group name'), 'Ads')
    type(group('Group 2').getByLabelText('Words that exclude'), 'discount')
    press('Remove group 1')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Web search (Tavily)' }))
    type(screen.getByLabelText('Blocked sites'), 'ads.example')
    press('Save')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({
      body: {
        configuration: {
          exclude: [{ group: 'Ads', words: ['discount'] }],
          sources: {
            sources: [{ id: 'google-news' }, { id: 'rss' }, { id: 'tavily', enabled: true }],
            blocked: ['ads.example']
          }
        }
      }
    })
  })

  it('offers Bing News beside Google News, switched off, and saves it once its user switches it on', async () => {
    const asked = stubApi({ [ROUTE]: () => json(richBot) })
    renderIn('en', form())

    const bing = screen.getByRole('checkbox', { name: 'Bing News' })
    expect(bing).not.toBeChecked()
    expect(bing).toHaveAccessibleDescription(
      'Searches Bing News by titles, as an addition to Google News: it finds fewer news. Needs no key.'
    )
    fireEvent.click(bing)
    press('Save')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({
      body: {
        configuration: {
          sources: {
            sources: [
              { id: 'google-news' },
              { id: 'rss' },
              { id: 'bing-news', kind: 'bing-news-rss', enabled: true, market: 'uk-UA' }
            ]
          }
        }
      }
    })
  })

  it('takes a whole ending among the blocked sites, even one in Cyrillic, and keeps the option of Russia as it was (I-94)', async () => {
    const asked = stubApi({ [ROUTE]: () => json(richBot) })
    renderIn('en', form())

    type(screen.getByLabelText('Blocked sites'), 'ads.example\n.RU\n.рф')
    press('Save')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({
      body: { configuration: { sources: { blocked: ['ads.example', '.ru', '.xn--p1ai'], leaveOutRussia: false } } }
    })
  })

  it('names the line of the blocked sites that is neither a domain nor an ending (I-94)', () => {
    const asked = stubApi({})
    renderIn('en', form())

    type(screen.getByLabelText('Blocked sites'), 'ads.example\nru')
    press('Save')

    expect(screen.getByLabelText('Blocked sites')).toHaveAccessibleDescription(
      'Line 2 is neither a domain such as example.com nor an ending such as .ru.'
    )
    expect(asked).toEqual([])
  })

  it.each([
    ['en', 'Topic 1', 'Search queries', 'Save', 'Query 2 is longer than 400 characters. Make it shorter.'],
    ['uk', 'Тема 1', 'Пошукові запити', 'Зберегти', 'Запит 2 довший за 400 символів. Скоротіть його.']
  ] as const)(
    'refuses a query too long on its field, sends nothing and goes to it, in %s',
    (locale, topic, label, save, text) => {
      const asked = stubApi({})
      renderIn(locale, form())
      const queries = group(topic).getByLabelText(label)

      type(queries, `short\n${'x'.repeat(401)}`)
      press(save)

      expect(queries).toHaveAccessibleDescription(text)
      expect(queries).toHaveFocus()
      expect(screen.getByRole('alert')).toBeInTheDocument()
      expect(asked).toEqual([])
    }
  )

  it('names the limit of the plan and adds no topic past it', () => {
    renderIn('en', form({ topicLimit: 3 }))

    expect(screen.getByRole('button', { name: 'Add a topic' })).toBeDisabled()
    expect(screen.getByText('Your plan allows at most 3 topics in a bot.')).toBeInTheDocument()
  })

  it('adds a topic and names no limit where the plan has none for the topics', () => {
    renderIn('en', form({ topicLimit: 'unlimited' }))

    expect(screen.getByRole('button', { name: 'Add a topic' })).toBeEnabled()
    expect(screen.queryByText(/Your plan allows at most/)).not.toBeInTheDocument()
    expect(screen.getByText(/Topics used: \d+, no limit/)).toBeInTheDocument()
  })

  it('does not switch on the web search with no key, nor save a bot with no source on', () => {
    const asked = stubApi({})
    renderIn('en', form({ hasTavilyKey: false }))

    const tavily = screen.getByRole('checkbox', { name: 'Web search (Tavily)' })
    expect(tavily).toBeDisabled()
    expect(tavily).toHaveAccessibleDescription('Needs a Tavily key, and neither this bot nor your account has one.')

    fireEvent.click(screen.getByRole('checkbox', { name: 'Google News' }))
    press('Save')
    expect(screen.getByText('Switch on at least one source.')).toBeInTheDocument()
    expect(asked).toEqual([])
  })

  it('tells a save over a version that another tab has passed, and a configuration it cannot show the fault of', async () => {
    stubApi({ [ROUTE]: () => refusal('version_conflict', 409) })
    const { unmount } = renderIn('en', form())
    press('Save')
    expect(await screen.findByRole('alert')).toHaveTextContent('This bot was changed meanwhile')
    unmount()

    const broken = { ...richBot, configuration: { ...richBot.configuration, timeZone: 'Nowhere' } }
    renderIn('en', <CriteriaForm bot={broken} topicLimit={3} hasTavilyKey />)
    press('Save')
    expect(await screen.findByRole('alert')).toHaveTextContent('Check the fields and try again.')
  })
})
