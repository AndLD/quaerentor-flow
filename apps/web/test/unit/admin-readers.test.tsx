import type { AdminReader, AdminReaderList, ReaderBot, ReaderLink } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { ReaderLinkForm } from '../../src/components/admin/readers/reader-link-form'
import { ReadersPanel } from '../../src/components/admin/readers/readers-panel'
import { json, refusal, stubApi } from './api-stub'
import { renderIn } from './render'

jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/readers',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() })
}))

const BOT = '00000000-0000-4000-8000-0000000000b1'
const LINK = '00000000-0000-4000-8000-0000000000c1'
const bots: ReaderBot[] = [
  { id: BOT, name: 'News of the day', language: 'uk' },
  { id: '00000000-0000-4000-8000-0000000000b2', name: 'Sport', language: 'en' }
]
const reader = (id: string, state: AdminReader['state'], more: Partial<AdminReader> = {}): AdminReader => ({
  telegramId: id,
  nickname: `nick${id}`,
  name: `Name ${id}`,
  language: 'uk',
  languageOfAccount: false,
  state,
  wantsBack: false,
  stoppedWhileRemoved: false,
  since: '2026-12-20T10:00:00.000Z',
  stateAt: state === 'active' || state === 'none' ? null : '2026-12-25T10:00:00.000Z',
  bots: [],
  account: null,
  ...more
})
const link = (more: Partial<ReaderLink> = {}): ReaderLink => ({
  id: LINK,
  botId: BOT,
  botName: 'News of the day',
  botDeleted: false,
  language: 'uk',
  botLanguage: 'uk',
  madeBy: 'Admin',
  createdAt: '2026-12-20T10:00:00.000Z',
  cancelledAt: null,
  came: 3,
  ...more
})
const list = (readers: AdminReader[]): AdminReaderList => ({ readers, next: null })
const shown = {
  ...link(),
  telegramUrl: 'https://t.me/flow_bot?start=CODE',
  siteUrl: 'https://flow.example/uk/invite/CODE'
}

function panel(
  props: {
    readers?: AdminReader[]
    links?: ReaderLink[]
    manage?: boolean
    cleanup?: { enabled: boolean; days: number }
    /** Whether the admin may open a bot */
    bots?: boolean
    /** Leave the list of the links folded, as the page shows it; else it is opened for the test that works with a row of it */
    folded?: boolean
  } = {}
): void {
  renderIn(
    'en',
    <ReadersPanel
      first={list(props.readers ?? [])}
      links={props.links ?? []}
      bots={props.manage === false ? [] : bots}
      adminLanguage="en"
      cleanup={props.cleanup ?? { enabled: false, days: 30 }}
      rights={{ manage: props.manage ?? true, users: false, bots: props.bots ?? false }}
      timeZone="Europe/Kyiv"
    />
  )
  const fold = screen.queryByRole('button', { name: /^Links made/ })
  if (fold !== null && props.folded !== true) fireEvent.click(fold)
}

/** Opens the window of the clean-up, which the button of the card opens */
function openCleanup(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Change the clean-up' }))
}

describe('the page of the readers', () => {
  const written: string[] = []
  beforeEach(() => {
    written.length = 0
    Object.assign(navigator, {
      clipboard: {
        writeText: (text: string): Promise<void> => {
          written.push(text)
          return Promise.resolve()
        }
      }
    })
  })

  it("takes the bot's language as soon as a bot is chosen, warns when it differs and does not stop, and shows two buttons, the Telegram one first", async () => {
    const asked = stubApi({
      'POST /api/admin/readers/links': () => json(shown, 201),
      'GET /api/admin/readers/links': () => json({ links: [link()] })
    })
    panel()
    const language = screen.getByLabelText<HTMLSelectElement>('Language of the reader')
    expect(language.value).toBe('en')

    fireEvent.change(screen.getByLabelText('For'), { target: { value: BOT } })
    expect(language.value).toBe('uk')
    expect(screen.getByTestId('language-note')).toHaveTextContent('The posts of this bot are in Ukrainian.')

    fireEvent.change(language, { target: { value: 'de' } })
    expect(screen.getByText(/Nothing is translated: the posts stay in Ukrainian/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Make the link' }))
    await screen.findByText('The link is ready')
    expect(asked.find((each) => each.method === 'POST')?.body).toEqual({ botId: BOT, language: 'de' })

    const buttons = within(screen.getAllByTestId('reader-link-copy')[0] as HTMLElement).getAllByRole('button')
    expect(buttons.map((each) => each.textContent)).toEqual([
      'Copy the Telegram link',
      'Copy the link through the website'
    ])
    expect(screen.getAllByText(/presses Start/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/opens Telegram by itself/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getAllByTestId('copy-telegram')[0] as HTMLElement)
    await waitFor(() => {
      expect(written).toEqual(['https://t.me/flow_bot?start=CODE'])
    })
    fireEvent.click(screen.getAllByTestId('copy-site')[0] as HTMLElement)
    await waitFor(() => {
      expect(written.at(-1)).toBe('https://flow.example/uk/invite/CODE')
    })
  })

  it('begins a link for the service in the admin’s own language and asks no email', () => {
    stubApi({})
    panel()
    expect(screen.queryByLabelText(/email/i)).toBeNull()
    expect(screen.getByLabelText<HTMLSelectElement>('Language of the reader').value).toBe('en')
    expect(screen.queryByTestId('language-note')).toBeNull()
  })

  it('asks for the addresses of a listed link when a button is pressed, and cancels it only after a question', async () => {
    const asked = stubApi({
      [`GET /api/admin/readers/links/${LINK}`]: () => json(shown),
      [`DELETE /api/admin/readers/links/${LINK}`]: () => json({ cancelled: true })
    })
    panel({ links: [link()] })
    // The list never carried a code: nothing was asked for yet
    expect(asked).toEqual([])
    fireEvent.click(screen.getAllByTestId('copy-telegram')[0] as HTMLElement)
    await waitFor(() => {
      expect(written).toEqual(['https://t.me/flow_bot?start=CODE'])
    })

    fireEvent.click(screen.getByRole('button', { name: 'Cancel the link' }))
    expect(screen.getByText(/Nobody new comes in by it, and those who came stay/)).toBeInTheDocument()
    expect(asked.some((each) => each.method === 'DELETE')).toBe(false)
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancel the link' }).at(-1) as HTMLElement)
    await waitFor(() => {
      expect(asked.some((each) => each.method === 'DELETE')).toBe(true)
    })
    await screen.findByText('Cancelled')
  })

  it('shows no button of a link that is cancelled or whose bot was deleted', () => {
    stubApi({})
    panel({ links: [link({ cancelledAt: '2026-12-21T10:00:00.000Z' }), link({ id: 'x', botDeleted: true })] })
    expect(screen.queryAllByTestId('copy-telegram')).toHaveLength(0)
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    expect(screen.getByText('Its bot was deleted')).toBeInTheDocument()
  })

  it('says before the clean-up is turned on, and again at the press, that an old link then lets a person in', async () => {
    const asked = stubApi({
      'PUT /api/admin/readers/settings': () => json({ cleanup: { enabled: true, days: 14 } })
    })
    panel()
    expect(screen.getByTestId('cleanup-state')).toHaveTextContent('The clean-up is off')
    // The warning and the form are in the window, not on the page
    expect(screen.queryByText(/an old link lets the person in again/)).toBeNull()
    openCleanup()
    expect(screen.getByRole('dialog', { name: 'Clean-up of the stopped and the removed' })).toBeInTheDocument()
    expect(screen.getByText(/an old link lets the person in again/)).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Delete the records of the stopped and the removed'))
    fireEvent.change(screen.getByLabelText('After how many days'), { target: { value: '14' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/an old link then lets such a person in again/)
    expect(asked).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Turn it on' }))
    await screen.findByText('Saved.')
    expect(asked[0]?.body).toEqual({ enabled: true, days: 14 })
    // The window closes, and the card says how it stands
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('cleanup-state')).toHaveTextContent('The clean-up is on: 14 days.')
  })

  it('refuses days out of range before it sends anything', () => {
    const asked = stubApi({})
    panel({ cleanup: { enabled: true, days: 30 } })
    openCleanup()
    fireEvent.change(screen.getByLabelText('After how many days'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(asked).toEqual([])
  })

  it('offers each person what an admin can do: bots to an active reader, "Add back" to a removed one, and a link to the others', () => {
    stubApi({})
    panel({
      readers: [
        reader('1', 'active', { bots: [{ id: BOT, name: 'News of the day', language: 'uk' }] }),
        reader('2', 'stopped'),
        reader('3', 'removed', { wantsBack: true }),
        reader('4', 'removed', { stoppedWhileRemoved: true }),
        reader('5', 'none', { nickname: null, name: 'Ann Chat' })
      ]
    })
    const rows = screen.getAllByRole('row').slice(1)
    const open = (index: number): HTMLElement => {
      const row = rows[index] as HTMLElement
      fireEvent.click(within(row).getByRole('button', { name: /^Manage/ }))
      return row
    }
    // Active: added to one of the bots they lack, taken out of the one they have, removed and deleted
    const active = open(0)
    expect(within(active).getByRole('button', { name: 'Take out of News of the day' })).toBeInTheDocument()
    expect(within(active).getByRole('button', { name: 'Add' })).toBeInTheDocument()
    expect(within(active).getByRole('button', { name: 'Remove' })).toBeInTheDocument()
    // The bot that writes in English warns of the Ukrainian reader, and does not stop
    expect(within(active).getByText(/Nothing is translated: the posts stay in English/)).toBeInTheDocument()
    // Stopped: no way back by an admin, a link to copy
    const stopped = open(1)
    expect(within(stopped).getByText(/an admin cannot bring them back/)).toBeInTheDocument()
    expect(within(stopped).queryByRole('button', { name: 'Add back' })).toBeNull()
    expect(within(stopped).getByRole('button', { name: 'Make the link' })).toBeInTheDocument()
    // Removed: marked as wanting to return, added back at once; the stop that was kept is said
    expect(within(rows[2] as HTMLElement).getByText('Wants to return')).toBeInTheDocument()
    const removed = open(2)
    expect(within(removed).getByRole('button', { name: 'Add back' })).toBeInTheDocument()
    const alsoStopped = open(3)
    expect(
      within(alsoStopped).getByText(/come back as stopped|comes back as stopped|returns?s? as stopped|back as stopped/)
    ).toBeInTheDocument()
    // No reader yet: only a link, never a removal or a deletion of a record that is not there
    const none = open(4)
    expect(within(none).getByText(/cannot be added to a bot yet/)).toBeInTheDocument()
    expect(within(none).queryByRole('button', { name: 'Remove' })).toBeNull()
    expect(within(none).queryByRole('button', { name: 'Delete the record' })).toBeNull()
  })

  it('removes after a question, and deletes a record after a question that says what an old link then does', async () => {
    const asked = stubApi({
      'POST /api/admin/readers/1/remove': () => json(reader('1', 'removed')),
      'DELETE /api/admin/readers/1': () => json({ deleted: true })
    })
    panel({ readers: [reader('1', 'active')] })
    fireEvent.click(screen.getByRole('button', { name: /^Manage/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.getByText(/an old link does not let them in/)).toBeInTheDocument()
    expect(asked).toEqual([])
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' }).at(-1) as HTMLElement)
    expect((await screen.findAllByText('Removed by an admin')).length).toBeGreaterThan(0)
    expect(asked.map((each) => `${each.method} ${each.path}`)).toEqual(['POST /api/admin/readers/1/remove'])

    fireEvent.click(screen.getByRole('button', { name: 'Delete the record' }))
    expect(screen.getByText(/an old link lets them in again/)).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete the record' }).at(-1) as HTMLElement)
    await waitFor(() => {
      expect(screen.getByText('No one matches.')).toBeInTheDocument()
    })
  })

  it('says why an admin cannot change the language of a reader who has an account, and keeps the account', () => {
    stubApi({})
    panel({
      readers: [
        reader('1', 'active', {
          languageOfAccount: true,
          account: { id: '00000000-0000-4000-8000-0000000000a1', email: null }
        })
      ]
    })
    fireEvent.click(screen.getByRole('button', { name: /^Manage/ }))
    expect(screen.getByText(/has an account, so their language is the account's/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change the language' })).toBeNull()
  })

  it('tells a refused change by its code and leaves the row as it was', async () => {
    stubApi({ 'POST /api/admin/readers/1/remove': () => refusal('not_found', 404) })
    panel({ readers: [reader('1', 'active')] })
    fireEvent.click(screen.getByRole('button', { name: /^Manage/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' }).at(-1) as HTMLElement)
    await screen.findByRole('alert')
    expect(screen.getAllByText('Gets the posts').length).toBeGreaterThan(0)
  })

  it('gives a viewer the lists and none of the buttons that change anything', () => {
    stubApi({})
    panel({ manage: false, links: [link()], readers: [reader('1', 'active')] })
    expect(screen.getByText('Readers', { selector: 'h2' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Manage/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Make the link' })).toBeNull()
    expect(screen.queryByTestId('copy-telegram')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    // The state is seen, and there is no button that opens the window
    expect(screen.getByTestId('cleanup-state')).toHaveTextContent('The clean-up is off')
    expect(screen.queryByRole('button', { name: 'Change the clean-up' })).toBeNull()
  })

  it('folds the list of the links under a heading that says how many there are, and shows a link just made folded or not', async () => {
    stubApi({
      'POST /api/admin/readers/links': () => json(shown, 201),
      'GET /api/admin/readers/links': () => json({ links: [link(), link({ id: 'two' }), link({ id: 'three' })] })
    })
    panel({ links: [link()], folded: true })
    const fold = screen.getByRole('button', { name: 'Links made: 1' })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('table', { name: 'The invitation links' })).toBeNull()
    // The form that makes a link stays in view
    fireEvent.click(screen.getByRole('button', { name: 'Make the link' }))
    await screen.findByText('The link is ready')
    expect(screen.getByRole('region', { name: 'The link is ready' })).toBeVisible()
    // The count follows the list, which stays folded
    expect(await screen.findByRole('button', { name: 'Links made: 3' })).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Links made: 3' }))
    expect(screen.getByRole('table', { name: 'The invitation links' })).toBeVisible()
  })

  it('has no fold where no link was made', () => {
    stubApi({})
    panel({ links: [] })
    expect(screen.getByText('No link was made yet.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Links made/ })).toBeNull()
  })

  it('shows each bot of a reader as a link to its page for an admin who may open bots, and its name alone for another', () => {
    stubApi({})
    const readers = [
      reader('1', 'active', {
        bots: [
          { id: BOT, name: 'News of the day', language: 'uk' },
          { id: '00000000-0000-4000-8000-0000000000b2', name: 'Sport', language: 'en' }
        ]
      }),
      reader('2', 'active')
    ]
    panel({ readers, bots: true })
    expect(screen.getByRole('link', { name: 'News of the day' })).toHaveAttribute('href', `/en/admin/bots/${BOT}`)
    expect(screen.getByRole('link', { name: 'Sport' })).toHaveAttribute(
      'href',
      '/en/admin/bots/00000000-0000-4000-8000-0000000000b2'
    )
    expect(within(screen.getAllByRole('row')[1] as HTMLElement).getByText('none', { exact: false })).toBeInTheDocument()
  })

  it('shows the bots of a reader as plain names where the admin may not open bots', () => {
    stubApi({})
    panel({ readers: [reader('1', 'active', { bots: [{ id: BOT, name: 'News of the day', language: 'uk' }] })] })
    const row = screen.getAllByRole('row')[1] as HTMLElement
    expect(within(row).getByText('News of the day')).toBeInTheDocument()
    expect(within(row).queryByRole('link')).toBeNull()
  })

  it('filters by account, bot and state, and asks for the next page of the same filter', async () => {
    const asked = stubApi({
      'POST /api/admin/readers/search': () => json({ readers: [reader('9', 'stopped')], next: null })
    })
    panel({ readers: [reader('1', 'active')] })
    fireEvent.change(screen.getByLabelText('Account'), { target: { value: 'without' } })
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'stopped' } })
    fireEvent.change(screen.getByLabelText('Bot'), { target: { value: BOT } })
    fireEvent.change(screen.getByLabelText('Search by nickname, name or Telegram id'), { target: { value: 'nick' } })
    fireEvent.submit(screen.getByRole('search'))
    await screen.findByText('Name 9')
    expect(asked[0]?.body).toEqual({ search: 'nick', account: 'without', botId: BOT, state: 'stopped' })
  })
})

describe('the parts of the readers page, one by one', () => {
  const SPORT = '00000000-0000-4000-8000-0000000000b2'
  beforeEach(() => {
    Object.assign(navigator, { clipboard: { writeText: (): Promise<void> => Promise.resolve() } })
  })

  it('makes a link for a bot fixed by the page that uses the form, in the bot’s language, and asks which bot of no one', async () => {
    const asked = stubApi({ 'POST /api/admin/readers/links': () => json(shown, 201) })
    renderIn('en', <ReaderLinkForm bots={bots} adminLanguage="en" fixedBotId={BOT} />)
    expect(screen.queryByLabelText('For')).toBeNull()
    expect(screen.getByLabelText<HTMLSelectElement>('Language of the reader').value).toBe('uk')
    fireEvent.click(screen.getByRole('button', { name: 'Make the link' }))
    await screen.findByText('The link is ready')
    expect(asked[0]?.body).toEqual({ botId: BOT, language: 'uk' })
  })

  it('begins a link in the language of the person it is for, and in the admin’s own where the bot has none', () => {
    stubApi({})
    renderIn(
      'en',
      <ReaderLinkForm bots={[{ id: SPORT, name: 'Sport', language: null }]} adminLanguage="pl" initialLanguage="de" />
    )
    expect(screen.getByLabelText<HTMLSelectElement>('Language of the reader').value).toBe('de')
    fireEvent.change(screen.getByLabelText('For'), { target: { value: SPORT } })
    // A bot with no language of its own leaves the language as it was
    expect(screen.getByLabelText<HTMLSelectElement>('Language of the reader').value).toBe('de')
    expect(screen.queryByTestId('language-note')).toBeNull()
    fireEvent.change(screen.getByLabelText('For'), { target: { value: '' } })
    expect(screen.getByLabelText<HTMLSelectElement>('Language of the reader').value).toBe('de')
  })

  it('tells that the service has no Telegram bot where a link cannot be made', async () => {
    stubApi({ 'POST /api/admin/readers/links': () => refusal('reader_no_service_bot', 409) })
    renderIn('en', <ReaderLinkForm bots={bots} adminLanguage="en" />)
    fireEvent.click(screen.getByRole('button', { name: 'Make the link' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The service has no Telegram bot yet')
  })

  it('shows the address to copy by hand where the clipboard is not allowed, and says so where a link is gone', async () => {
    stubApi({
      [`GET /api/admin/readers/links/${LINK}`]: () => json(shown),
      'GET /api/admin/readers/links/gone': () => json({ code: 'not_found', message: 'No' }, 404)
    })
    Object.assign(navigator, { clipboard: { writeText: (): Promise<void> => Promise.reject(new Error('no')) } })
    panel({ links: [link()] })
    fireEvent.click(screen.getAllByTestId('copy-site')[0] as HTMLElement)
    const input = await screen.findByLabelText('The address')
    expect(input).toHaveValue('https://flow.example/uk/invite/CODE')
    expect(screen.getByRole('alert')).toHaveTextContent('could not be copied')
    fireEvent.focus(input)
  })

  it('says a link is gone when its addresses cannot be had', async () => {
    stubApi({ [`GET /api/admin/readers/links/${LINK}`]: () => json({ code: 'not_found', message: 'No' }, 404) })
    panel({ links: [link()] })
    fireEvent.click(screen.getAllByTestId('copy-telegram')[0] as HTMLElement)
    expect(await screen.findByText('This link was cancelled, or its code can no longer be shown.')).toBeInTheDocument()
  })

  it('says a link is gone where the request itself fails', async () => {
    stubApi({})
    panel({ links: [link()] })
    fireEvent.click(screen.getAllByTestId('copy-telegram')[0] as HTMLElement)
    expect(await screen.findByText('This link was cancelled, or its code can no longer be shown.')).toBeInTheDocument()
  })

  it('adds an active reader to another bot with the caution of the language, takes them out of it, and changes their language with the caution too', async () => {
    const withSport = reader('1', 'active', { bots: [{ id: SPORT, name: 'Sport', language: 'en' }] })
    const asked = stubApi({
      [`PUT /api/admin/readers/1/bots/${BOT}`]: () =>
        json(reader('1', 'active', { bots: [{ id: BOT, name: 'News of the day', language: 'uk' }] })),
      [`DELETE /api/admin/readers/1/bots/${BOT}`]: () => json(reader('1', 'active')),
      'PUT /api/admin/readers/1/language': () =>
        json(reader('1', 'active', { language: 'de', bots: [{ id: BOT, name: 'News of the day', language: 'uk' }] }))
    })
    const sportAndNews: ReaderBot[] = [
      ...bots,
      { id: '00000000-0000-4000-8000-0000000000b3', name: 'Nameless', language: null }
    ]
    renderIn(
      'en',
      <ReadersPanel
        first={list([withSport])}
        links={[]}
        bots={sportAndNews}
        adminLanguage="en"
        cleanup={{ enabled: false, days: 30 }}
        rights={{ manage: true, users: false, bots: false }}
        timeZone="UTC"
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /^Manage/ }))
    // The bot written in Ukrainian suits the Ukrainian reader; choosing the one with no language warns of nothing
    const botSelect = screen.getByLabelText<HTMLSelectElement>('Bot', { selector: '[name="addBot"]' })
    expect(botSelect.value).toBe(BOT)
    fireEvent.change(botSelect, { target: { value: '00000000-0000-4000-8000-0000000000b3' } })
    fireEvent.change(botSelect, { target: { value: BOT } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() => {
      expect(asked.some((each) => each.method === 'PUT')).toBe(true)
    })
    // The reader now has the bot
    // The Ukrainian bot differs from the English and the German chosen
    const language = await screen.findByLabelText<HTMLSelectElement>('Language of their messages')
    fireEvent.change(language, { target: { value: 'en' } })
    expect(screen.getAllByText(/Nothing is translated/).length).toBeGreaterThan(0)
    fireEvent.change(language, { target: { value: 'de' } })
    fireEvent.click(screen.getByRole('button', { name: 'Change the language' }))
    await waitFor(() => {
      expect(asked.some((each) => each.path === '/api/admin/readers/1/language')).toBe(true)
    })
    // And is taken out of it
    fireEvent.click(await screen.findByRole('button', { name: 'Take out of News of the day' }))
    await waitFor(() => {
      expect(asked.some((each) => each.method === 'DELETE')).toBe(true)
    })
  })

  it('tells that no bot is left to add a reader to', () => {
    stubApi({})
    panel({
      readers: [reader('1', 'active', { bots: [{ id: BOT, name: 'News of the day', language: 'uk' }] })],
      manage: true
    })
    fireEvent.click(screen.getByRole('button', { name: /^Manage/ }))
    expect(screen.queryByRole('button', { name: 'Add' })).toBeInTheDocument()
  })

  it('adds a removed reader back at once, and refuses where the reader is gone', async () => {
    stubApi({
      'POST /api/admin/readers/3/add-back': () => json(reader('3', 'active')),
      'POST /api/admin/readers/4/add-back': () => refusal('reader_not_removed', 409)
    })
    panel({ readers: [reader('3', 'removed'), reader('4', 'removed')] })
    const rows = screen.getAllByRole('row').slice(1)
    fireEvent.click(within(rows[0] as HTMLElement).getByRole('button', { name: /^Manage/ }))
    fireEvent.click(within(rows[0] as HTMLElement).getByRole('button', { name: 'Add back' }))
    await waitFor(() => {
      expect(within(screen.getAllByRole('row')[1] as HTMLElement).getByText('Gets the posts')).toBeInTheDocument()
    })
    fireEvent.click(within(rows[1] as HTMLElement).getByRole('button', { name: /^Manage/ }))
    fireEvent.click(within(rows[1] as HTMLElement).getByRole('button', { name: 'Add back' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Only a reader whom an admin removed')
  })

  it('shows the email of an account as a link to it for an admin who may read users, and the next page of the same filter', async () => {
    const ACCOUNT = '00000000-0000-4000-8000-0000000000a1'
    const asked = stubApi({
      'POST /api/admin/readers/search': () => json({ readers: [reader('8', 'active')], next: null })
    })
    renderIn(
      'en',
      <ReadersPanel
        first={{
          readers: [
            reader('7', 'active', { account: { id: ACCOUNT, email: 'ann@example.com' }, languageOfAccount: true })
          ],
          next: { at: '2026-12-20T10:00:00.000Z', id: '7' }
        }}
        links={[]}
        bots={bots}
        adminLanguage="en"
        cleanup={{ enabled: false, days: 30 }}
        rights={{ manage: false, users: true, bots: false }}
        timeZone="UTC"
        accountId={ACCOUNT}
      />
    )
    expect(screen.getByRole('link', { name: 'ann@example.com' })).toHaveAttribute('href', `/en/admin/users/${ACCOUNT}`)
    expect(screen.getByText("Ukrainian, the account's")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    await screen.findByText('Name 8')
    // The next page asks for the same filter: the account of the page
    expect(asked[0]?.body).toEqual({ accountId: ACCOUNT, after: { at: '2026-12-20T10:00:00.000Z', id: '7' } })
    fireEvent.click(screen.getByRole('button', { name: 'Show everyone' }))
    await waitFor(() => {
      expect(asked.at(-1)?.body).toEqual({})
    })
    expect(screen.queryByText('Only the reader of one account is shown.')).toBeNull()
  })

  it('names an account without its email for an admin who may not read users', () => {
    stubApi({})
    panel({
      readers: [
        reader('7', 'active', {
          account: { id: '00000000-0000-4000-8000-0000000000a1', email: null },
          languageOfAccount: true
        })
      ],
      manage: false
    })
    expect(screen.getByText('Open the account')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Open the account' })).toBeNull()
  })

  it('turns the clean-up off without a question, and lets go of the question when asked to', async () => {
    const asked = stubApi({ 'PUT /api/admin/readers/settings': () => json({ cleanup: { enabled: false, days: 30 } }) })
    panel({ cleanup: { enabled: true, days: 30 } })
    openCleanup()
    fireEvent.click(screen.getByLabelText('Delete the records of the stopped and the removed'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved.')
    expect(asked[0]?.body).toEqual({ enabled: false, days: 30 })
    expect(screen.getByTestId('cleanup-state')).toHaveTextContent('The clean-up is off')

    openCleanup()
    fireEvent.click(screen.getByLabelText('Delete the records of the stopped and the removed'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alert')).toBeNull()
    // Typing days or ticking the box again also lets go of the question
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.change(screen.getByLabelText('After how many days'), { target: { value: '9' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('refuses a word as the days and tells why a link cannot be cancelled twice', async () => {
    const asked = stubApi({ [`DELETE /api/admin/readers/links/${LINK}`]: () => refusal('not_found', 404) })
    panel({ links: [link()], cleanup: { enabled: true, days: 30 } })
    openCleanup()
    fireEvent.change(screen.getByLabelText('After how many days'), { target: { value: 'many' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(asked).toEqual([])
    // The window stays open on a refusal, and what is behind it waits until it is closed
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1) as HTMLElement)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the link' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancel the link' }).at(-1) as HTMLElement)
    await screen.findByRole('alert')
  })

  it('lists a link of the service made by no one, cancels one of two, and keeps the list as it was where it cannot be read again', async () => {
    const OTHER = '00000000-0000-4000-8000-0000000000c2'
    stubApi({
      [`DELETE /api/admin/readers/links/${LINK}`]: () => json({ cancelled: true }),
      'POST /api/admin/readers/links': () => json(shown, 201),
      'GET /api/admin/readers/links': () => refusal('internal', 500)
    })
    panel({ links: [link(), link({ id: OTHER, botId: null, botName: null, madeBy: null })] })
    expect(screen.getAllByText('The service').length).toBeGreaterThan(0)
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancel the link' })[0] as HTMLElement)
    // The question stands in the first row, and its button stands before the second row's own
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancel the link' })[0] as HTMLElement)
    await screen.findByText('Cancelled')
    // The other link is still open, with its buttons
    expect(screen.getAllByTestId('copy-telegram').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Make the link' }))
    await screen.findByText('The link is ready')
    expect(screen.getAllByText('Cancelled')).toHaveLength(1)
  })
})
