import type { BotSource, LibrarySource } from '@quaerentor/contracts'
import { type BoundFunctions, fireEvent, type queries, screen, waitFor, within } from '@testing-library/react'
import type { JSX } from 'react'
import { DraftEditor } from '../../src/components/bots/draft/draft-scope'
import { SourcesEditor } from '../../src/components/bots/sources/sources-editor'
import { matchesSearch, tagsOf } from '../../src/lib/bots/library-search'
import { json, refusal, stubApi } from './api-stub'
import { BOT_ID } from './bot-fixture'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/bots', useRouter: () => mockRouter }))

const ADD = `POST /api/bots/${BOT_ID}/sources`
const REMOVE = `POST /api/bots/${BOT_ID}/sources/removals`
const MARK = `POST /api/bots/${BOT_ID}/sources/marks`

const grid: LibrarySource = {
  id: '00000000-0000-4000-8000-0000000000e1',
  kind: 'feed',
  address: 'https://grid.example/rss',
  name: 'Grid feed',
  tags: { topics: ['energy'], country: 'Ukraine', language: null, content: 'news' },
  dead: false
}
const site: LibrarySource = {
  id: '00000000-0000-4000-8000-0000000000e2',
  kind: 'outlet',
  address: 'sport.example',
  name: 'Sport site',
  dead: true,
  own: 'private'
}
const chosen: BotSource = {
  kind: 'outlet',
  address: 'sport.example',
  name: 'Sport site',
  sourceId: site.id,
  dead: true,
  off: false,
  found: true,
  ofRussia: false,
  private: false,
  shared: true
}
const added: BotSource = {
  kind: 'feed',
  address: grid.address,
  name: grid.name,
  sourceId: grid.id,
  dead: false,
  off: false,
  found: false,
  ofRussia: false,
  private: false,
  shared: true
}

const editor = (
  sources: BotSource[] = [chosen],
  library: LibrarySource[] = [grid, site],
  leavesOut = false
): JSX.Element => <SourcesEditor botId={BOT_ID} leavesOut={leavesOut} initialSources={sources} library={library} />

const region = (name: string): BoundFunctions<typeof queries> => within(screen.getByRole('region', { name }))
const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }))
}

describe("the search of the library's entries", () => {
  it('matches every word in the name, the address or a tag, and the tag chosen', () => {
    expect(tagsOf([grid, site])).toEqual(['energy', 'news', 'Ukraine'])
    expect(matchesSearch(grid, 'GRID ukraine', null)).toBe(true)
    expect(matchesSearch(grid, 'grid sport', null)).toBe(false)
    expect(matchesSearch(grid, '', 'energy')).toBe(true)
    expect(matchesSearch(site, '', 'energy')).toBe(false)
  })
})

describe("the choice of a bot's sources", () => {
  it("shows what the bot takes with its marks, and the library with its tags and one's own entries", () => {
    // A feed that the configuration has and the library has not
    const bare: BotSource = {
      kind: 'feed',
      address: 'http://old.example/rss',
      name: 'old.example',
      dead: false,
      off: true,
      found: false,
      ofRussia: false,
      private: false,
      shared: false
    }
    renderIn('en', editor([chosen, bare]))

    const taken = region('This bot’s sources')
    expect(taken.getByText('http://old.example/rss')).toBeInTheDocument()
    expect(taken.getByText('Feed · switched off')).toBeInTheDocument()
    expect(taken.getByText('Site · found by the runs · does not answer')).toBeInTheDocument()
    const library = region('Library')
    expect(library.getByText('Feed · energy · news · Ukraine')).toBeInTheDocument()
    expect(library.getByText('Site · private · does not answer')).toBeInTheDocument()
    expect(library.getByText('Added')).toBeInTheDocument()
  })

  it('marks a source that the service gave the bot at its start, and one that the user chose has no such mark (28.9)', () => {
    const given: BotSource = {
      ...added,
      address: 'https://rss.dw.com/rdf/rss-ukr-all',
      name: 'Deutsche Welle',
      starter: true
    }
    renderIn('en', editor([given, chosen]))

    const taken = region('This bot’s sources')
    expect(taken.getByText('Feed · given at the start')).toBeInTheDocument()
    expect(taken.getByText('Site · found by the runs · does not answer')).toBeInTheDocument()
    expect(taken.getAllByText(/given at the start/)).toHaveLength(1)
  })

  it("says beside a source of Russia what the option does to it: the user's own is read, a found one is left out", () => {
    const own: BotSource = { ...added, address: 'https://lenta.ru/rss', name: 'Lenta', ofRussia: true }
    const found: BotSource = { ...chosen, address: 'rt.com', name: 'RT', ofRussia: true }
    renderIn('en', editor([own, found, chosen], [grid, site], true))

    const taken = region('This bot’s sources')
    expect(taken.getByText(/Read even while “Leave out media from Russia” is on/)).toBeInTheDocument()
    expect(taken.getByText(/left out while “Leave out media from Russia” is on/)).toBeInTheDocument()
    expect(taken.getAllByText(/Leave out media from Russia/)).toHaveLength(2)
  })

  it('says nothing of Russia while the option is off', () => {
    const own: BotSource = { ...added, address: 'https://lenta.ru/rss', name: 'Lenta', ofRussia: true }
    renderIn('en', editor([own], [grid, site], false))

    expect(screen.queryByText(/Leave out media from Russia/)).not.toBeInTheDocument()
  })

  it('finds an entry by words and by a tag, and says when nothing matches', () => {
    renderIn('en', editor([]))

    type('Search the library', 'sport')
    expect(screen.queryByRole('button', { name: 'Add Grid feed' })).not.toBeInTheDocument()
    type('Search the library', 'nothing at all')
    expect(screen.getByText('Nothing matches.')).toBeInTheDocument()
    type('Search the library', '')
    press('energy')
    expect(screen.getByRole('button', { name: 'energy' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: 'Add Sport site' })).not.toBeInTheDocument()
    press('energy')
    expect(screen.getByRole('button', { name: 'Add Sport site' })).toBeInTheDocument()
  })

  it('adds an entry of the library and takes one off the bot', async () => {
    const asked = stubApi({
      [ADD]: () => json({ sources: [chosen, added] }),
      [REMOVE]: () => json({ sources: [chosen] })
    })
    renderIn('en', editor())

    press('Add Grid feed')
    expect(await screen.findByRole('button', { name: 'Remove Grid feed' })).toBeInTheDocument()
    expect(mockRouter.refresh).toHaveBeenCalled()
    press('Remove Grid feed')
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Remove Grid feed' })).not.toBeInTheDocument()
    })
    expect(asked.map(({ body }) => body)).toEqual([{ sourceId: grid.id }, { kind: 'feed', address: grid.address }])
  })

  it("adds to and takes from the bot's draft, by the draft's own routes, where the draft is what the page shows (task 21.15)", async () => {
    const asked = stubApi({
      [`POST /api/bots/${BOT_ID}/draft/sources`]: () => json({ sources: [chosen, added] }),
      [`POST /api/bots/${BOT_ID}/draft/sources/removals`]: () => json({ sources: [chosen] })
    })
    renderIn(
      'en',
      <DraftEditor botId={BOT_ID} scope={{ view: 'draft', exists: true, revision: 2 }} sitesNote>
        {editor()}
      </DraftEditor>
    )

    expect(screen.getByText('The sites of the library are changed at once, not in the draft.')).toBeInTheDocument()
    press('Add Grid feed')
    expect(await screen.findByRole('button', { name: 'Remove Grid feed' })).toBeInTheDocument()
    press('Remove Grid feed')
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Remove Grid feed' })).not.toBeInTheDocument()
    })
    expect(asked.map(({ path }) => path)).toEqual([
      `/api/bots/${BOT_ID}/draft/sources`,
      `/api/bots/${BOT_ID}/draft/sources/removals`
    ])
  })

  it('switches the mark Private of a source on and off, tells that the entry stays, and leads to the page of the bots library (I-197)', async () => {
    const asked = stubApi({ [MARK]: () => json({ sources: [{ ...chosen, private: true }] }) })
    renderIn('en', editor())

    expect(screen.getByRole('link', { name: 'Bots library' })).toHaveAttribute('href', `/en/app/bots/${BOT_ID}/library`)
    expect(screen.getByText(/not said to exist there/)).toBeInTheDocument()
    expect(screen.getByText(/its news still stand, with their links/)).toBeInTheDocument()
    const box = screen.getByRole('checkbox', { name: 'Keep Sport site private' })
    expect(box).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(box)

    expect(await screen.findByText(/The source stays in the library/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Keep Sport site private' })).toHaveAttribute('aria-checked', 'true')
    expect(asked.map(({ body }) => body)).toEqual([{ kind: 'outlet', address: 'sport.example', private: true }])
  })

  it('takes the mark off a source, in the draft by the same route of the draft (I-197)', async () => {
    const asked = stubApi({
      [`POST /api/bots/${BOT_ID}/draft/sources/marks`]: () => json({ sources: [{ ...chosen, private: false }] })
    })
    renderIn(
      'en',
      <DraftEditor botId={BOT_ID} scope={{ view: 'draft', exists: true, revision: 2 }} sitesNote>
        {editor([{ ...chosen, private: true, shared: false }])}
      </DraftEditor>
    )

    expect(screen.queryByText(/The source stays in the library/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Keep Sport site private' }))

    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: 'Keep Sport site private' })).toHaveAttribute('aria-checked', 'false')
    })
    expect(asked.map(({ body }) => body)).toEqual([{ kind: 'outlet', address: 'sport.example', private: false }])
  })

  it('tells why an entry was not taken off', async () => {
    stubApi({ [REMOVE]: () => refusal('version_conflict', 409) })
    renderIn('en', editor())

    press('Remove Sport site')

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove Sport site' })).toBeEnabled()
  })

  it('tells why an entry was not added', async () => {
    stubApi({ [ADD]: () => refusal('feed_site_taken') })
    renderIn('en', editor())

    press('Add Grid feed')

    expect(await screen.findByRole('alert')).toHaveTextContent('already reads a feed of this site')
  })

  it("adds a source of one's own, private or shared, and empties the form", async () => {
    const asked = stubApi({ [ADD]: () => json({ sources: [added] }) })
    renderIn('en', editor([], []))
    expect(screen.getByText('No feeds or sites yet. Add them from the library or add your own.')).toBeInTheDocument()
    expect(screen.getByText(/nothing to suggest yet/)).toBeInTheDocument()

    // Where the list is empty, the button stands in its card
    const chosen = screen.getByRole('region', { name: 'This bot’s sources' })
    expect(within(chosen).getByRole('button', { name: 'Add your own source' })).toBeInTheDocument()
    press('Add your own source')
    expect(
      within(screen.getByRole('dialog', { name: 'Add your own source' })).getByText(/without your name/)
    ).toBeInTheDocument()
    type('What it is', 'outlet')
    expect(screen.getByText(/needs that search switched on/)).toBeInTheDocument()
    type('Site', ' grid.example ')
    type('Name', ' Grid ')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Keep it private' }))
    press('Add source')

    expect(await screen.findByRole('status')).toHaveTextContent('Grid is added.')
    expect(asked[0]?.body).toEqual({ kind: 'outlet', address: 'grid.example', name: 'Grid', private: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add your own source' })).toHaveFocus()
    })
    press('Add your own source')
    expect(screen.getByLabelText('Feed address')).toHaveValue('')
    expect(screen.getByLabelText('Name')).toHaveValue('')
  })

  it("asks before it throws away what was typed of a source of one's own, and keeps it when the save fails", async () => {
    stubApi({ [ADD]: () => refusal('source_address') })
    renderIn('en', editor())

    press('Add your own source')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    press('Add your own source')
    type('Feed address', 'http://grid.example/rss')
    type('Name', 'Grid')
    press('Add source')
    expect(await screen.findByRole('alert')).toHaveTextContent('This address cannot be used')
    expect(screen.getByLabelText('Name')).toHaveValue('Grid')

    press('Cancel')
    expect(screen.getByText('Throw away what you typed?')).toBeInTheDocument()
    press('Keep editing')
    expect(screen.getByLabelText('Feed address')).toHaveValue('http://grid.example/rss')
    press('Cancel')
    press('Throw it away')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('sends no source without an address and a name, and tells what the API refused', async () => {
    const asked = stubApi({ [ADD]: () => refusal('source_address') })
    renderIn('uk', editor([], []))

    press('Додати власне джерело')
    press('Додати джерело')
    expect(screen.getByLabelText('Адреса стрічки')).toHaveAccessibleDescription('Напишіть адресу стрічки.')
    expect(asked).toEqual([])

    type('Адреса стрічки', 'http://grid.example/rss')
    type('Назва', 'Мережа')
    press('Додати джерело')
    expect(await screen.findByRole('alert')).toHaveTextContent('Цю адресу не можна використати')
  })
})
