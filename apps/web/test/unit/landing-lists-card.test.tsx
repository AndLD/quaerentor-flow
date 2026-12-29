import type { AdminBotsLibraryList, AdminLibraryBot, LandingState, SiteLanguage } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { LandingListsCard } from '../../src/components/admin/landing-lists/landing-lists-card'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

// The two views of the landing page's lists in the admin area (I-234): the lists in the order that visitors see, moved by the buttons and by dragging, added
// to and taken out of; the second view with a box for each language; and what each refusal of the API shows.

const mockRefresh = jest.fn<Promise<boolean>, []>()
jest.mock('../../src/lib/bots-library/refresh-landing-bots', () => ({ refreshLandingBots: () => mockRefresh() }))

const id = (n: number): string => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`
const [A, B, C, D] = [id(1), id(2), id(3), id(4)]
const entry = (botId: string, name: string, isPublic = true): LandingState['lists'][number]['bots'][number] => ({
  botId,
  name,
  public: isPublic,
  language: 'uk'
})
const LANGUAGES: readonly SiteLanguage[] = ['uk', 'en', 'ru', 'fr', 'de', 'pl']

/** The six lists, with the bots given for some of them, at the version given. */
function state(
  lists: Partial<Record<SiteLanguage, readonly LandingState['lists'][number]['bots'][number][]>> = {},
  settings = { shown: 2, reserve: 1 },
  version = 3
): LandingState {
  return {
    settings,
    lists: LANGUAGES.map((language) => ({ language, version, bots: [...(lists[language] ?? [])] }))
  }
}
const adminBot = (botId: string, name: string): AdminLibraryBot =>
  ({ botId, name, owner: { id: A, email: 'a@example.com', name: 'A' }, landing: [] }) as unknown as AdminLibraryBot
const found = (...bots: AdminLibraryBot[]): AdminBotsLibraryList =>
  ({
    bots,
    statistics: {},
    total: bots.length,
    page: 1,
    pages: 1
  }) as unknown as AdminBotsLibraryList

const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const names = (): string[] =>
  within(screen.getByRole('list', { name: 'Bots of the list' }))
    .getAllByTestId('landing-bot')
    .map((row) => row.querySelector('[data-selectable]')?.textContent ?? '')

// jsdom has no pointer events: the page reads the kind of the pointer and where it is, so a test makes them as the mouse's, with these two added
class TestPointerEvent extends MouseEvent {
  readonly pointerType: string
  readonly pointerId: number
  constructor(type: string, init: MouseEventInit & { pointerType?: string; pointerId?: number } = {}) {
    super(type, init)
    this.pointerType = init.pointerType ?? ''
    this.pointerId = init.pointerId ?? 0
  }
}
Object.defineProperty(window, 'PointerEvent', { value: TestPointerEvent, configurable: true })
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 50))

beforeEach(() => {
  mockRefresh.mockReset()
  mockRefresh.mockResolvedValue(true)
})

describe('the lists by language', () => {
  it('shows the list of a language in the order that visitors see, with what each bot is to them', () => {
    renderIn(
      'en',
      <LandingListsCard
        first={state({ uk: [entry(A, 'First'), entry(B, 'Second', false), entry(C, 'Third'), entry(D, 'Fourth')] })}
        canManage
      />
    )

    expect(names()).toEqual(['First', 'Second', 'Third', 'Fourth'])
    const marks = screen.getAllByTestId('landing-mark').map((mark) => mark.textContent)
    expect(marks).toEqual(['Shown', 'Not public now', 'Shown', 'Not shown'])
    expect(screen.getByTestId('landing-count')).toHaveTextContent('4 of 3 places taken')
    // The list is past its size: a lowered number left a bot in it, and none is added
    expect(screen.getByTestId('landing-full')).toBeInTheDocument()
  })

  it('shows the list of another language alone, and an empty one says that visitors see the samples', () => {
    renderIn(
      'en',
      <LandingListsCard first={state({ uk: [entry(A, 'First')], en: [entry(B, 'Only English')] })} canManage />
    )

    fireEvent.change(screen.getByLabelText('Language of the website'), { target: { value: 'en' } })
    expect(names()).toEqual(['Only English'])
    fireEvent.change(screen.getByLabelText('Language of the website'), { target: { value: 'pl' } })
    expect(screen.getByTestId('landing-empty')).toHaveTextContent('visitors see the samples alone')
  })

  it('moves a bot by the buttons and saves the whole list at once against the version that was read, then ends the page’s kept copy', async () => {
    const saved = state({ uk: [entry(B, 'Second'), entry(A, 'First')] }, { shown: 6, reserve: 0 }, 4)
    const asked = stubApi({ [`PUT /api/admin/bots-library/landing/uk`]: () => json(saved) })
    renderIn(
      'en',
      <LandingListsCard
        first={state({ uk: [entry(A, 'First'), entry(B, 'Second')] }, { shown: 6, reserve: 0 })}
        canManage
      />
    )

    expect(screen.getByRole('button', { name: 'Move First up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move Second down' })).toBeDisabled()
    press('Move Second up')

    await waitFor(() => {
      expect(names()).toEqual(['Second', 'First'])
    })
    expect(asked).toEqual([
      { method: 'PUT', path: '/api/admin/bots-library/landing/uk', body: { version: 3, bots: [B, A] } }
    ])
    expect(mockRefresh).toHaveBeenCalledTimes(1)
  })

  it('moves a bot down by its button', async () => {
    const asked = stubApi({
      'PUT /api/admin/bots-library/landing/uk': () =>
        json(state({ uk: [entry(B, 'Second'), entry(A, 'First')] }, { shown: 6, reserve: 0 }, 4))
    })
    renderIn(
      'en',
      <LandingListsCard
        first={state({ uk: [entry(A, 'First'), entry(B, 'Second')] }, { shown: 6, reserve: 0 })}
        canManage
      />
    )

    press('Move First down')

    await waitFor(() => {
      expect(names()).toEqual(['Second', 'First'])
    })
    expect(asked[0]?.body).toEqual({ version: 3, bots: [B, A] })
  })

  it('takes a bot out, and says where the list stands afterwards', async () => {
    const asked = stubApi({
      'PUT /api/admin/bots-library/landing/uk': () =>
        json(state({ uk: [entry(B, 'Second')] }, { shown: 6, reserve: 0 }, 4))
    })
    renderIn(
      'en',
      <LandingListsCard
        first={state({ uk: [entry(A, 'First'), entry(B, 'Second')] }, { shown: 6, reserve: 0 })}
        canManage
      />
    )

    press('Take First out of the list')

    await waitFor(() => {
      expect(names()).toEqual(['Second'])
    })
    expect(asked[0]?.body).toEqual({ version: 3, bots: [B] })
    expect(screen.getByTestId('landing-count')).toHaveTextContent('1 of 6 places taken')
  })

  it('moves a bot by dragging its handle, with a mouse and with a finger, to the row under the pointer', async () => {
    const rects = (): void => {
      jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const row = this.closest('[data-testid="landing-bot"]')
        const index = row === null ? 0 : Array.from(row.parentElement?.children ?? []).indexOf(row)
        const top = row === this ? index * 40 : 0
        return { top, bottom: top + 40, left: 0, right: 100, width: 100, height: 40, x: 0, y: top } as DOMRect
      })
      HTMLElement.prototype.setPointerCapture = jest.fn()
    }
    rects()
    const asked = stubApi({
      'PUT /api/admin/bots-library/landing/uk': () =>
        json(state({ uk: [entry(B, 'Second'), entry(C, 'Third'), entry(A, 'First')] }, { shown: 6, reserve: 0 }, 4))
    })
    renderIn(
      'en',
      <LandingListsCard
        first={state({ uk: [entry(A, 'First'), entry(B, 'Second'), entry(C, 'Third')] }, { shown: 6, reserve: 0 })}
        canManage
      />
    )

    for (const pointerType of ['mouse', 'touch'] as const) {
      const handle = screen.getByRole('button', { name: 'Drag First to move it' })
      fireEvent.pointerDown(handle, { pointerType, pointerId: 1, button: 0, clientY: 10 })
      fireEvent.pointerMove(handle, { pointerType, pointerId: 1, clientY: 100 })
      fireEvent.pointerUp(handle, { pointerType, pointerId: 1, clientY: 100 })
      await waitFor(() => {
        expect(names()).toEqual(['Second', 'Third', 'First'])
      })
      expect(asked.at(-1)?.body).toEqual({ version: 3, bots: [B, C, A] })
      break
    }
    // A press that does not move, or that is cancelled, saves nothing
    await settle()
    const count = asked.length
    const handle = screen.getByRole('button', { name: 'Drag Second to move it' })
    fireEvent.pointerDown(handle, { pointerType: 'touch', pointerId: 2, clientY: 10 })
    fireEvent.pointerUp(handle, { pointerType: 'touch', pointerId: 2, clientY: 10 })
    fireEvent.pointerDown(handle, { pointerType: 'touch', pointerId: 3, clientY: 10 })
    fireEvent.pointerMove(handle, { pointerType: 'touch', pointerId: 3, clientY: 120 })
    fireEvent.pointerCancel(handle, { pointerType: 'touch', pointerId: 3 })
    // A press of the right button, and a move or a lift with nothing pressed, begin and end nothing
    fireEvent.pointerDown(handle, { pointerType: 'mouse', pointerId: 4, button: 2, clientY: 10 })
    fireEvent.pointerUp(handle, { pointerType: 'mouse', pointerId: 4, clientY: 120 })
    fireEvent.pointerMove(handle, { pointerType: 'mouse', pointerId: 4, clientY: 120 })
    await settle()
    expect(asked).toHaveLength(count)
    jest.restoreAllMocks()
  })

  it('adds a public bot that the list lacks from a search, at the end, and not one that it holds', async () => {
    const asked = stubApi({
      'POST /api/admin/bots-library/search': () => json(found(adminBot(A, 'First'), adminBot(C, 'Third'))),
      'PUT /api/admin/bots-library/landing/uk': () =>
        json(state({ uk: [entry(A, 'First'), entry(C, 'Third')] }, { shown: 6, reserve: 0 }, 4))
    })
    renderIn('en', <LandingListsCard first={state({ uk: [entry(A, 'First')] }, { shown: 6, reserve: 0 })} canManage />)

    fireEvent.change(screen.getByLabelText('Search the public bots by name, owner’s email or id'), {
      target: { value: ' third ' }
    })
    press('Find')
    const add = await screen.findByRole('button', { name: 'Add Third' })
    expect(screen.queryByRole('button', { name: 'Add First' })).not.toBeInTheDocument()
    fireEvent.click(add)

    await waitFor(() => {
      expect(names()).toEqual(['First', 'Third'])
    })
    expect(asked[0]?.body).toEqual({ search: 'third', show: 'public', sort: 'published', page: 1 })
    expect(asked[1]?.body).toEqual({ version: 3, bots: [A, C] })
  })

  it('cannot add to a full list, and says so', async () => {
    stubApi({ 'POST /api/admin/bots-library/search': () => json(found(adminBot(C, 'Third'))) })
    renderIn(
      'en',
      <LandingListsCard
        first={state({ uk: [entry(A, 'First'), entry(B, 'Second')] }, { shown: 1, reserve: 1 })}
        canManage
      />
    )

    expect(screen.getByTestId('landing-full')).toHaveTextContent('The list is full')
    press('Find')
    expect(await screen.findByRole('button', { name: 'Add Third' })).toBeDisabled()
  })

  it('reads the lists again when another admin changed one meanwhile, and says so', async () => {
    const now = state({ uk: [entry(C, 'Third')] }, { shown: 6, reserve: 0 }, 9)
    let saves = 0
    const asked = stubApi({
      'PUT /api/admin/bots-library/landing/uk': () => {
        saves += 1
        return saves === 1 ? refusal('landing_list_stale', 409) : json(state({}, { shown: 6, reserve: 0 }, 10))
      },
      'GET /api/admin/bots-library/landing': () => json(now)
    })
    renderIn(
      'en',
      <LandingListsCard
        first={state({ uk: [entry(A, 'First'), entry(B, 'Second')] }, { shown: 6, reserve: 0 })}
        canManage
      />
    )

    press('Move Second up')

    expect(await screen.findByTestId('landing-changed')).toHaveTextContent('Another admin changed a list')
    expect(names()).toEqual(['Third'])
    expect(asked.map(({ method }) => method)).toEqual(['PUT', 'GET'])
    // The next save is made against the version that was read again
    press('Take Third out of the list')
    await waitFor(() => {
      expect(asked).toHaveLength(3)
    })
    expect(asked[2]?.body).toEqual({ version: 9, bots: [] })
  })

  it('shows the refusal itself when the lists cannot be read again after a stale save', async () => {
    stubApi({
      'PUT /api/admin/bots-library/landing/uk': () => refusal('landing_list_stale', 409),
      'GET /api/admin/bots-library/landing': () => refusal('internal', 500)
    })
    renderIn('en', <LandingListsCard first={state({ uk: [entry(A, 'First'), entry(B, 'Second')] })} canManage />)

    press('Move Second up')

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByTestId('landing-changed')).not.toBeInTheDocument()
  })

  it('reads a language that the lists lack as an empty list at version 0', async () => {
    const asked = stubApi({
      'POST /api/admin/bots-library/search': () => json(found(adminBot(C, 'Third'))),
      'PUT /api/admin/bots-library/landing/uk': () => json(state({ uk: [entry(C, 'Third')] }, undefined, 1))
    })
    renderIn('en', <LandingListsCard first={{ settings: { shown: 6, reserve: 0 }, lists: [] }} canManage />)

    expect(screen.getByTestId('landing-empty')).toBeInTheDocument()
    press('Find')
    fireEvent.click(await screen.findByRole('button', { name: 'Add Third' }))

    await waitFor(() => {
      expect(names()).toEqual(['Third'])
    })
    expect(asked[1]?.body).toEqual({ version: 0, bots: [C] })
  })

  it('shows what the API refused when a bot cannot be added', async () => {
    stubApi({ 'PUT /api/admin/bots-library/landing/uk': () => refusal('landing_bot_not_public', 409) })
    renderIn(
      'en',
      <LandingListsCard
        first={state({ uk: [entry(A, 'First'), entry(B, 'Second')] }, { shown: 6, reserve: 0 })}
        canManage
      />
    )

    press('Move Second up')

    expect(await screen.findByRole('alert')).toHaveTextContent('not public now')
  })

  it('gives the order of a list to all the languages only after it is asked', async () => {
    const asked = stubApi({
      'POST /api/admin/bots-library/landing/uk/copy': () =>
        json(state({ uk: [entry(A, 'First')] }, { shown: 6, reserve: 0 }, 4))
    })
    renderIn('en', <LandingListsCard first={state({ uk: [entry(A, 'First')] }, { shown: 6, reserve: 0 })} canManage />)

    press('Use this order for all languages')
    expect(screen.getByText(/Give the order of the list of Українська to all the other lists\?/)).toBeInTheDocument()
    expect(asked).toHaveLength(0)
    press('Use this order now')

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toEqual({ method: 'POST', path: '/api/admin/bots-library/landing/uk/copy', body: { version: 3 } })
    expect(mockRefresh).toHaveBeenCalledTimes(1)
  })

  it('shows an admin who may only read the lists, and no control that changes one', () => {
    renderIn(
      'en',
      <LandingListsCard first={state({ uk: [entry(A, 'First'), entry(B, 'Second')] })} canManage={false} />
    )

    expect(names()).toEqual(['First', 'Second'])
    expect(screen.getByRole('button', { name: 'Move Second up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Drag First to move it' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Use this order for all languages' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Find' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save the numbers' })).not.toBeInTheDocument()
  })
})

describe('the two numbers', () => {
  it('are saved together, and what the API answers is what stands', async () => {
    const asked = stubApi({
      'PUT /api/admin/bots-library/landing-settings': () => json(state({}, { shown: 4, reserve: 2 }))
    })
    renderIn('en', <LandingListsCard first={state({})} canManage />)

    expect(screen.getByLabelText('Bots visitors see')).toHaveValue(2)
    fireEvent.change(screen.getByLabelText('Bots visitors see'), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText('Places in reserve'), { target: { value: '2' } })
    press('Save the numbers')

    expect(await screen.findByText(/A lowered number takes no bot out of a list/)).toBeInTheDocument()
    expect(asked[0]?.body).toEqual({ shown: 4, reserve: 2 })
    expect(screen.getByLabelText('Bots visitors see')).toHaveValue(4)
  })

  it('are refused out of their ranges without asking the API', () => {
    const asked = stubApi({})
    renderIn('en', <LandingListsCard first={state({})} canManage />)

    fireEvent.change(screen.getByLabelText('Bots visitors see'), { target: { value: '13' } })
    press('Save the numbers')

    expect(screen.getByText('A whole number from 1 to 12.')).toBeInTheDocument()
    expect(asked).toHaveLength(0)
  })
})

describe('the lists by bot', () => {
  const open = (lists: Parameters<typeof state>[0], settings = { shown: 6, reserve: 0 }): void => {
    renderIn('en', <LandingListsCard first={state(lists, settings)} canManage />)
    fireEvent.click(screen.getByRole('tab', { name: 'By bot' }))
  }

  it('shows each public bot with a box for each language and its position in the lists that hold it', async () => {
    stubApi({ 'POST /api/admin/bots-library/search': () => json(found(adminBot(A, 'First'), adminBot(B, 'Second'))) })
    open({ uk: [entry(B, 'Second'), entry(A, 'First')], en: [entry(A, 'First')] })

    const row = (await screen.findAllByTestId('landing-bot-row'))[0]
    expect(row).toBeDefined()
    const first = within(row as HTMLElement)
    expect(first.getByRole('checkbox', { name: 'Українська' })).toBeChecked()
    expect(first.getByRole('checkbox', { name: 'English' })).toBeChecked()
    expect(first.getByRole('checkbox', { name: 'Русский' })).not.toBeChecked()
    expect(first.getAllByTestId('landing-position').map((position) => position.textContent)).toEqual(['2nd', '1st'])
  })

  it('puts a bot at the end of a language’s list by a tick, and takes it out by an untick, in the first view too', async () => {
    const asked = stubApi({
      'POST /api/admin/bots-library/search': () => json(found(adminBot(A, 'First'), adminBot(B, 'Second'))),
      'PUT /api/admin/bots-library/landing/en': () =>
        json(state({ uk: [entry(B, 'Second')], en: [entry(B, 'Second'), entry(A, 'First')] }, undefined, 4)),
      'PUT /api/admin/bots-library/landing/uk': () =>
        json(state({ en: [entry(B, 'Second'), entry(A, 'First')] }, undefined, 5))
    })
    open({ uk: [entry(B, 'Second')], en: [entry(B, 'Second')] })

    const rows = await screen.findAllByTestId('landing-bot-row')
    fireEvent.click(within(rows[0] as HTMLElement).getByRole('checkbox', { name: 'English' }))
    await waitFor(() => {
      expect(within(rows[0] as HTMLElement).getByRole('checkbox', { name: 'English' })).toBeChecked()
    })
    expect(asked[1]?.body).toEqual({ version: 3, bots: [B, A] })
    expect(within(rows[0] as HTMLElement).getByTestId('landing-position')).toHaveTextContent('2nd')

    fireEvent.click(within(rows[1] as HTMLElement).getByRole('checkbox', { name: 'Українська' }))
    await waitFor(() => {
      expect(within(rows[1] as HTMLElement).getByRole('checkbox', { name: 'Українська' })).not.toBeChecked()
    })
    expect(asked[2]?.body).toEqual({ version: 4, bots: [] })

    // What the second view changed is in the first
    fireEvent.click(screen.getByRole('tab', { name: 'By language' }))
    fireEvent.change(screen.getByLabelText('Language of the website'), { target: { value: 'en' } })
    expect(names()).toEqual(['Second', 'First'])
  })

  it('cannot tick the box of a full list, and says why', async () => {
    stubApi({ 'POST /api/admin/bots-library/search': () => json(found(adminBot(A, 'First'))) })
    open({ uk: [entry(B, 'Second')] }, { shown: 1, reserve: 0 })

    const box = within((await screen.findAllByTestId('landing-bot-row'))[0] as HTMLElement).getByRole('checkbox', {
      name: 'Українська'
    })
    expect(box).toBeDisabled()
    expect(box).toHaveAccessibleDescription('The list of Українська is full: take a bot out of it first.')
  })

  it('searches and sorts as the library’s list does, and turns its pages', async () => {
    const asked = stubApi({
      'POST /api/admin/bots-library/search': () =>
        json({ ...found(adminBot(A, 'First')), total: 30, page: 1, pages: 2 })
    })
    open({})

    await screen.findByText('First')
    fireEvent.change(screen.getByLabelText('Order'), { target: { value: 'likes' } })
    fireEvent.change(screen.getByLabelText('Search the public bots by name, owner’s email or id'), {
      target: { value: 'kyiv' }
    })
    press('Find')
    await waitFor(() => {
      expect(asked).toHaveLength(2)
    })
    expect(asked[1]?.body).toEqual({ search: 'kyiv', show: 'public', sort: 'likes', page: 1 })
    press('Next page')
    await waitFor(() => {
      expect(asked).toHaveLength(3)
    })
    expect(asked[2]?.body).toEqual({ search: 'kyiv', show: 'public', sort: 'likes', page: 2 })
  })
})
