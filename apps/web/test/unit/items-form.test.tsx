import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import type { JSX } from 'react'
import { ItemsForm } from '../../src/components/bots/items/items-form'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID, richBot } from './bot-fixture'
import { renderIn } from './render'

// A save with a key renders the whole form once for each of a dozen edits, 0.5 s alone and 1.6 s for the longest test here; a machine under load
// slows that several times over, beyond the 5 s of the default, so the tests of this file have a limit that fits what they do
jest.setTimeout(30_000)

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const SAVE = `PUT /api/bots/${BOT_ID}`
const SECRET = `PUT /api/bots/${BOT_ID}/request-secrets/API_KEY`
const TEST = `POST /api/bots/${BOT_ID}/fixed-item-tests`

const type = (label: string | RegExp, value: string, index = 0): void => {
  const fields = screen.getAllByLabelText(label)
  fireEvent.change(fields[index] as HTMLElement, { target: { value } })
}
const press = (name: string | RegExp, index = 0): void => {
  fireEvent.click(screen.getAllByRole('button', { name })[index] as HTMLElement)
}
const form = (itemLimit: number | 'unlimited' = 5): JSX.Element => (
  <ItemsForm bot={richBot} itemLimit={itemLimit} savedSecrets={[]} />
)

const secret = {
  name: 'API_KEY',
  hint: '…1234',
  updatedAt: '2026-12-16T10:00:00.000Z',
  origins: ['https://api.example.com'],
  unbound: []
}

/** Adds an item filled by a request to the first topic and fills it, with a header that holds a secret. */
function fillItem(): void {
  press('Add an item filled by a request')
  fillFirst()
}

/** Fills the first item on the page; the fixture's own item, filled by a search, stands after it. */
function fillFirst(): void {
  type('Text of the line', 'USD {USD}')
  type('What it is about, one per line', 'dollar')
  type('Link of the source', 'https://example.com/')
  type('Name of the source', 'Bank')
  // A new item opens its first value, and a line opens in place of the one that was open
  type('Name of the value', 'USD')
  type('JSON path', '$.rate')
  press('Edit request 1')
  type('Address', 'https://api.example.com/')
  type('Headers, one Name: value per line', 'X-Key: {secret:API_KEY}')
  type('Value of API_KEY', 'a-key-1234')
}

/** Confirms the removal that the press of a remove button asked for. */
const confirmRemoval = (): void => {
  press('Yes, remove')
}

/** The bot of the fixture with a saved item filled by a request, whose value is read by a selector. */
const botWithQuote = (quote: Record<string, unknown> = {}): typeof richBot => ({
  ...richBot,
  configuration: {
    ...richBot.configuration,
    topics: richBot.configuration.topics.map((topic) =>
      topic.id === 'energy'
        ? {
            ...topic,
            fixedItems: [
              {
                kind: 'api' as const,
                id: 'quote',
                position: 1,
                text: 'USD {USD}',
                subject: ['dollar'],
                link: 'https://example.com/',
                label: 'Bank',
                timeoutMs: 10000,
                retries: 2,
                requests: [
                  {
                    id: 'main',
                    method: 'GET' as const,
                    url: 'https://api.example.com/',
                    query: {},
                    headers: { 'X-Key': '{secret:API_KEY}' }
                  }
                ],
                fields: [{ name: 'USD', type: 'text' as const, selector: '.rate' }],
                ...quote
              }
            ]
          }
        : topic
    )
  }
})

describe('the form of the fixed items', () => {
  it('saves a new item with the name of its secret and never its value, and the value apart, at once', async () => {
    const asked = stubApi({ [SAVE]: () => json({ ...richBot, version: 4 }), [SECRET]: () => json(secret) })
    renderIn('en', form())

    fillItem()
    press('Save the value')
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ method: 'PUT', path: `/api/bots/${BOT_ID}/request-secrets/API_KEY` })
    expect(asked[0]?.body).toEqual({ value: 'a-key-1234', origins: ['https://api.example.com'] })
    expect((await screen.findAllByText(/Saved: …1234/)).length).toBeGreaterThan(0)

    press('Save')
    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    expect(JSON.stringify(asked[1]?.body)).toContain('{secret:API_KEY}')
    expect(JSON.stringify(asked[1]?.body)).not.toContain('a-key-1234')
  })

  it('tells at once a secret that no value is saved for, and takes the value in the request that uses it', async () => {
    stubApi({ [SECRET]: () => json(secret) })
    renderIn('en', <ItemsForm bot={botWithQuote()} itemLimit={5} savedSecrets={[]} />)

    expect(screen.getAllByText(/No value is saved for API_KEY/).length).toBeGreaterThan(0)
    press('Edit request 1')
    expect(screen.getByText(/This request needs a value for API_KEY/)).toBeInTheDocument()
    type('Value of API_KEY', 'a-key-1234', 1)
    press('Save the value', 1)

    await waitFor(() => {
      expect(screen.queryByText(/No value is saved for API_KEY/)).not.toBeInTheDocument()
    })
    expect(screen.getAllByText(/Saved: …1234/).length).toBeGreaterThan(0)
  })

  it('saves a value by Enter in its field, says when the network is down, and never sends the form of the settings', async () => {
    const asked = stubApi({})
    renderIn('en', form())

    fillItem()
    const field = screen.getAllByLabelText('Value of API_KEY')[0] as HTMLElement
    fireEvent.keyDown(field, { key: 'Enter' })
    fireEvent.keyDown(field, { key: 'a' })

    expect(await screen.findByRole('alert')).toBeVisible()
    expect(asked.map((one) => one.method)).toEqual(['PUT'])
    expect(asked[0]?.path).toBe(`/api/bots/${BOT_ID}/request-secrets/API_KEY`)
  })

  it('keeps a secret that the API says a request uses, and says so when the network is down for a removal or an addition', async () => {
    stubApi({ [`DELETE /api/bots/${BOT_ID}/request-secrets/OLD_KEY`]: () => refusal('request_secret_in_use', 409) })
    renderIn('en', <ItemsForm bot={richBot} itemLimit={5} savedSecrets={[{ ...secret, name: 'OLD_KEY' }]} />)

    press('Remove OLD_KEY')
    expect(await screen.findByRole('alert')).toHaveTextContent('still uses this secret')
    expect(screen.getByText('{secret:OLD_KEY}')).toBeInTheDocument()

    stubApi({})
    press('Remove OLD_KEY')
    await waitFor(() => {
      expect(screen.getAllByRole('alert').length).toBeGreaterThan(0)
    })
    type('Name', 'NEW_KEY')
    type(/Value of NEW_KEY/, 'a-key-1234')
    fireEvent.keyDown(screen.getByLabelText(/Value of NEW_KEY/), { key: 'Enter' })
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Enter' })
    await waitFor(() => {
      expect(screen.getAllByRole('alert').length).toBeGreaterThan(1)
    })
  })

  it('says why a new secret was refused, and ignores the other keys of its fields', async () => {
    stubApi({ [`PUT /api/bots/${BOT_ID}/request-secrets/NEW_KEY`]: () => refusal('request_secret_limit', 409) })
    renderIn('en', form())

    type('Name', 'NEW_KEY')
    type(/Value of NEW_KEY/, 'a-key-1234')
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'a' })
    fireEvent.keyDown(screen.getByLabelText(/Value of NEW_KEY/), { key: 'a' })
    press('Add the secret')

    expect(await screen.findByRole('alert')).toHaveTextContent('20 secrets')
  })

  it('says why a value was not saved', async () => {
    stubApi({ [SECRET]: () => refusal('request_secret_limit', 409) })
    renderIn('en', form())

    fillItem()
    press('Save the value')

    expect(await screen.findByRole('alert')).toHaveTextContent('20 secrets')
  })

  it('adds a secret by its name, and refuses a name that is not one before it asks', async () => {
    const asked = stubApi({
      [`PUT /api/bots/${BOT_ID}/request-secrets/NEW_KEY`]: () => json({ ...secret, name: 'NEW_KEY' })
    })
    renderIn('en', form())

    type('Name', 'new key')
    type(/Value of/, 'a-key-1234')
    press('Add the secret')
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(asked).toHaveLength(0)

    type('Name', 'NEW_KEY')
    press('Add the secret')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]?.body).toEqual({ value: 'a-key-1234', origins: [] })
    expect(await screen.findByText('{secret:NEW_KEY}')).toBeInTheDocument()
  })

  it('says that a saved value does not hold for an address that a request now names, and holds for the one it was given for', () => {
    const elsewhere = { ...secret, origins: ['https://elsewhere.example'] }
    const { unmount } = renderIn('en', <ItemsForm bot={botWithQuote()} itemLimit={5} savedSecrets={[elsewhere]} />)
    expect(screen.getAllByText(/was given for other addresses than https:\/\/api.example.com/).length).toBeGreaterThan(
      0
    )
    unmount()

    renderIn('en', <ItemsForm bot={botWithQuote()} itemLimit={5} savedSecrets={[secret]} />)
    expect(screen.queryByText(/was given for other addresses/)).not.toBeInTheDocument()
  })

  it('takes away a secret that no request uses, and keeps the one that a request uses', async () => {
    const asked = stubApi({ [`DELETE /api/bots/${BOT_ID}/request-secrets/OLD_KEY`]: () => json({ deleted: true }) })
    const used = { ...secret, name: 'API_KEY' }
    const old = { ...secret, name: 'OLD_KEY' }
    renderIn('en', <ItemsForm bot={botWithQuote()} itemLimit={5} savedSecrets={[used, old]} />)

    expect(screen.getByRole('button', { name: 'Remove API_KEY' })).toBeDisabled()
    expect(screen.getByText(/Used by Energy: item 1, request 1/)).toBeInTheDocument()
    expect(screen.getByText('No request uses it.')).toBeInTheDocument()
    press('Remove OLD_KEY')

    await waitFor(() => {
      expect(screen.queryByText('{secret:OLD_KEY}')).not.toBeInTheDocument()
    })
    expect(asked).toHaveLength(1)
  })

  it('shows what is wrong, sends nothing, and stops at the limit of the plan', () => {
    const asked = stubApi({})
    renderIn('en', form(2))

    press('Add an item filled by a request')
    press('Save')

    // The first line that a save refused is open, and every line that holds a problem is marked, so that no error stays in a closed form
    expect(screen.getAllByText('Enter an HTTPS address.')).toHaveLength(1)
    expect(screen.getAllByText('Needs fixing')).toHaveLength(2)
    expect(screen.getByRole('group', { name: /^Value 1/ })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /^Request 1/ })).not.toBeInTheDocument()
    expect(screen.getByText('Your plan allows no more than 2 fixed items in a bot.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Add an item filled by a request' })[0]).toBeDisabled()
    press('Remove item 1')
    expect(screen.getAllByLabelText('Text of the line')).toHaveLength(1)
    expect(asked).toHaveLength(0)
  })

  it('adds items with no stop at a limit where the plan has none', () => {
    renderIn('en', form('unlimited'))

    for (let count = 0; count < 4; count += 1) press('Add an item filled by a request')
    expect(screen.getAllByRole('button', { name: 'Add an item filled by a request' })[0]).toBeEnabled()
    expect(screen.queryByText(/Your plan allows no more than/)).not.toBeInTheDocument()
  })

  it('edits every part of an item of either kind', () => {
    stubApi({})
    renderIn('en', form())

    fillItem()
    type('Emoji (optional)', '$')
    type('Place in the topic', '2')
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Monday' })[0] as HTMLElement)
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Monday' })[0] as HTMLElement)
    type('Method', 'POST')
    type('Query, one name=value per line', 'a=1')
    type('Body, one name=value per line', 'b=2')
    type('Headers, one Name: value per line', 'accept: json')
    press('Edit value 1')
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Highlight the value' })[0] as HTMLElement)
    type('Lowest allowed', '1')
    type('Highest allowed', '9')
    type('Decimals shown', '2')
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Show a comma for the decimal point' })[0] as HTMLElement)
    type('Read it by', 'selector')
    type('Selector of a page', '.rate')
    type('Type', 'text')
    type('Longest allowed, characters', '5')
    type('Type', 'date')
    type('Date format', 'dd.MM')
    press('Add a request')
    press('Edit value 1')
    type('From the answer of', 'main')
    press('Remove request 2')
    confirmRemoval()
    press('Add a value')
    press('Remove value 2')
    confirmRemoval()
    press('Add an item filled by a search')
    const item = within(screen.getByRole('group', { name: 'Item 2' }))
    fireEvent.change(item.getByLabelText('Search query'), { target: { value: 'oil' } })
    fireEvent.change(item.getByLabelText('What the value is'), { target: { value: 'the price' } })
    const [source] = item.getByRole('group', { name: 'Sources' }).querySelectorAll('button')
    fireEvent.click(source as HTMLElement)

    expect(item.getByLabelText('Search query')).toHaveValue('oil')
    expect(source).toBeChecked()
  })

  it('tests the requests and shows the answer and the values, or why there are none', async () => {
    let limited = false
    stubApi({
      [TEST]: () =>
        limited
          ? refusal('data_request_test_limit', 429)
          : json({
              answers: [
                { requestId: 'main', body: '{"rate": 41}', cut: true },
                { requestId: 'two', cut: false, problem: { code: 'refused', detail: 'forbidden-address' } }
              ],
              values: [
                { name: 'USD', value: '41' },
                { name: 'EUR', problem: { code: 'not_found' } }
              ]
            })
    })
    renderIn('en', form())

    press('Add an item filled by a request')
    press('Test the request')
    expect(await screen.findByRole('alert')).toHaveTextContent('Fill in the requests')
    fillFirst()
    press('Test the request')

    expect(await screen.findByText('41')).toBeInTheDocument()
    expect(screen.getByText('The request was blocked (forbidden-address)')).toBeInTheDocument()
    expect(screen.getByText('Only the start of the answer is shown.')).toBeInTheDocument()
    expect(screen.getByText('Nothing was found here')).toBeInTheDocument()
    limited = true
    press('Test the request')
    expect(await screen.findByText(/all the request tests/)).toBeInTheDocument()
  })

  it('shows a saved key by its hint, and edits a saved item of requests with its sources', async () => {
    const asked = stubApi({ [SAVE]: () => json(richBot), [SECRET]: () => json(secret) })
    const hint = { ...secret, hint: '…9999' }
    const bot = botWithQuote()
    renderIn('en', <ItemsForm bot={bot} itemLimit={5} savedSecrets={[hint]} />)

    press('Edit request 1')
    expect(screen.getAllByText(/Saved: …9999/).length).toBeGreaterThan(0)
    press('Edit value 1')
    expect(screen.getByLabelText('Selector of a page')).toHaveValue('.rate')
    type('Link of the source', 'https://example.com/day')
    type('Name of the source', 'National bank')
    type('Text of the line', 'Dollar {USD}')
    type('What it is about, one per line', 'the dollar')
    press('Add a value')
    type('Name of the value', 'EUR')
    press('Edit value 1')
    expect(screen.getByLabelText('Name of the value')).toHaveValue('USD')
    press('Remove value 2')
    confirmRemoval()
    const monday = screen.getAllByRole('checkbox', { name: 'Monday' })[0] as HTMLElement
    fireEvent.click(monday)
    expect(monday).toBeChecked()
    fireEvent.click(monday)
    expect(monday).not.toBeChecked()
    const sources = screen.getByRole('group', { name: 'Sources' }).querySelectorAll('button')
    const source = sources[0] as HTMLElement
    fireEvent.click(source)
    fireEvent.click(source)
    type('Look back, hours', '48')
    for (let added = 0; added < 4; added += 1) press('Add a request')
    type('Address', 'https://api.example.com/two')
    press('Edit request 1')
    expect(screen.getByLabelText('Address')).toHaveValue('https://api.example.com/')
    expect(screen.queryByRole('button', { name: 'Add a request' })).not.toBeInTheDocument()
    for (let number = 5; number > 1; number -= 1) {
      press(`Remove request ${String(number)}`)
      confirmRemoval()
    }
    press('Save')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
  })

  it('lists each value and each request as a line that says what it holds, never a header or a key', () => {
    stubApi({})
    const bot = botWithQuote({
      requests: [
        {
          id: 'main',
          method: 'GET' as const,
          url: 'https://user:pass@api.example.com/NBUStatService/v1/statdirectory/exchange?key=SECRET-KEY',
          query: {},
          headers: { 'X-Token': 'HEADER-VALUE' }
        }
      ],
      fields: [
        { name: 'dollar', type: 'number' as const, path: '$.rate' },
        { type: 'text' as const, selector: '.name', name: '' }
      ]
    })
    const { container } = renderIn('en', <ItemsForm bot={bot} itemLimit={5} savedSecrets={[]} />)

    expect(screen.getByText('Value 1: dollar (number)')).toBeInTheDocument()
    expect(screen.getByText('Value 2: no name yet (text)')).toBeInTheDocument()
    expect(
      screen.getByText('Request 1: GET https://api.example.com/NBUStatService/v1/statdirectory/exchange…')
    ).toBeInTheDocument()
    expect(container).not.toHaveTextContent(/SECRET-KEY|HEADER-VALUE|X-Token|user:pass/)
    // Every form is shut, and the buttons are named for a screen reader
    expect(screen.queryByLabelText('Name of the value')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit value 2' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getAllByRole('button', { name: 'Remove value 1' })[0]).toBeInTheDocument()
  })

  it('opens one line of an item at a time, and shuts it by its button or by Done', () => {
    stubApi({})
    renderIn('en', <ItemsForm bot={botWithQuote()} itemLimit={5} savedSecrets={[]} />)

    press('Edit value 1')
    expect(screen.getAllByRole('button', { name: 'Edit value 1' })[0]).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Name of the value')).toBeInTheDocument()
    press('Edit request 1')
    expect(screen.queryByLabelText('Name of the value')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Address')).toBeInTheDocument()
    press('Done')
    expect(screen.queryByLabelText('Address')).not.toBeInTheDocument()
    press('Edit request 1')
    press('Edit request 1')
    expect(screen.queryByLabelText('Address')).not.toBeInTheDocument()
  })

  it('asks before it removes a line, and keeps it when the answer is no', () => {
    stubApi({})
    renderIn('en', <ItemsForm bot={botWithQuote()} itemLimit={5} savedSecrets={[]} />)

    press('Remove value 1')
    expect(screen.getByRole('alert')).toHaveTextContent('Remove value 1?')
    press('Keep it')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText(/^Value 1: USD/)).toBeInTheDocument()

    press('Remove value 1')
    confirmRemoval()
    expect(screen.queryByText(/^Value 1: USD/)).not.toBeInTheDocument()
    // The last request of an item is not removed
    expect(screen.queryByRole('button', { name: 'Remove request 1' })).not.toBeInTheDocument()
  })

  it('opens the line that a save refused, with its error, and marks the others', async () => {
    const asked = stubApi({})
    const bot = botWithQuote({
      requests: [
        {
          id: 'main',
          method: 'GET' as const,
          url: 'http://insecure.example/',
          query: {},
          headers: {}
        },
        { id: 'two', method: 'GET' as const, url: 'https://ok.example/', query: {}, headers: {} }
      ],
      fields: [{ name: 'USD', type: 'text' as const, selector: '.rate', request: 'main' }]
    })
    renderIn('en', <ItemsForm bot={bot} itemLimit={5} savedSecrets={[]} />)
    expect(screen.queryByLabelText('Address')).not.toBeInTheDocument()

    press('Save')

    expect(await screen.findByText('Enter an HTTPS address.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Edit request 1' })[0]).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Address')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('group', { name: /^Request 1/ })).toContainElement(screen.getByLabelText('Address'))
    expect(screen.getAllByText('Needs fixing')).toHaveLength(1)
    expect(asked).toHaveLength(0)
  })
})
